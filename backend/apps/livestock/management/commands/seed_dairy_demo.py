"""Synthetic dairy herd for manual tests (local/staging only).

Creates a dairy herd with a realistic history in an existing organization: cows in every
lactation and reproduction stage, heifers, calves and bulls, individual milkings with a
lactation curve, discards under withdrawal and colostrum, tank receipts, priced deliveries,
quality analyses, matings, pregnancies, calvings, heats, sanitary handlings, vaccinations,
weighings, clinical records, grazing, sales and a cull.

Values go through the same services the API uses (deliveries -> "Venda de leite"
receivables, sales -> "Venda de Animais" revenue), so dashboards and reports read them like
real entries. Days that already have a farm daily total are skipped, because individual and
total milk entries cannot be combined on the same farm and date.

Every seeded animal is tagged with ``data["seed"] == "dairy-demo"``; the command refuses to
run twice on the same organization.
"""
import math
import random
import uuid
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.farms.models import Farm
from apps.livestock import dairy_reproduction_commands as commands
from apps.livestock import dairy_sales, milk_tanks
from apps.livestock.models import (
    Animal, AnimalBatch, Birth, Breed, CattleAnimalProfile, CattleGrazing, CattleManagement,
    CattleManagementEntry, CattleMilkDailyTotal, CattleMilkRecord, CattlePasture, ClinicalRecord,
    DairyMilkCostSetting, HealthRecord, HeatRecord, Mating, Pregnancy, Species, VaccinationRecord,
    WeightRecord,
)
from apps.organizations.models import Organization

SEED = "dairy-demo"
GESTATION = 283
NAMES = [
    "Mimosa", "Estrela", "Malhada", "Pintada", "Bonita", "Formosa", "Cereja", "Jabuticaba", "Princesa", "Rainha",
    "Duquesa", "Baronesa", "Faceira", "Serena", "Morena", "Branquinha", "Canela", "Pimenta", "Graúna", "Jandaia",
    "Esmeralda", "Safira", "Pérola", "Ametista", "Turquesa", "Violeta", "Margarida", "Rosinha", "Orquídea", "Camélia",
    "Acácia", "Bromélia", "Hortênsia", "Magnólia", "Gardênia", "Begônia", "Dália", "Tulipa", "Jasmim", "Lavanda",
    "Aurora", "Brisa", "Garoa", "Neblina", "Lua", "Ventania", "Alvorada", "Paineira", "Ipê", "Aroeira",
    "Candeia", "Lagoa", "Campina", "Vereda", "Cascata", "Ribeira", "Cachoeira", "Serrana", "Mineira", "Goiana",
    "Baiana", "Paulista", "Gaúcha", "Cuiabana", "Fortuna", "Alegria", "Sorte", "Vitória", "Glória", "Esperança",
    "Bela", "Doçura", "Fofura", "Pipoca", "Paçoca", "Cocada", "Quindim", "Rapadura", "Melado", "Mel",
]
BULLS = [("TR-01", "Trovão", "Girolando"), ("TR-02", "Imperador", "Gir Leiteiro"), ("TR-03", "Barão", "Holandês")]
SEMEN = ["Sêmen Holandês · Goldwyn", "Sêmen Gir Leiteiro · Radar", "Sêmen Girolando 3/4 · Fartura", "Sêmen Jersey · Valentino"]
BUYER = "Laticínio Serra Verde"
VET = "Dra. Ana Ribeiro"


def d2(value):
    return Decimal(value).quantize(Decimal("0.01"))


class Command(BaseCommand):
    help = "Popula a pecuária leiteira de uma organização com rebanho e lançamentos sintéticos para testes."

    def add_arguments(self, parser):
        parser.add_argument("--organization", required=True, help="ID ou nome exato da organização.")
        parser.add_argument("--user", help="E-mail do usuário admin/gerente que assina os lançamentos (padrão: primeiro admin).")
        parser.add_argument("--cows", type=int, default=80, help="Vacas adultas (padrão 80).")
        parser.add_argument("--heifers", type=int, default=25, help="Novilhas (padrão 25).")
        parser.add_argument("--days", type=int, default=90, help="Dias de histórico de ordenha (padrão 90).")
        parser.add_argument("--seed", type=int, default=42, help="Semente aleatória, para repetir o mesmo rebanho.")

    def handle(self, *args, **options):
        org = self._organization(options["organization"])
        if Animal.objects.filter(farm__organization=org, data__seed=SEED).exists():
            raise CommandError("Esta organização já recebeu o rebanho sintético de leite.")
        self.rand = random.Random(options["seed"])
        self.today = timezone.localdate()
        self.user = self._user(org, options.get("user"))
        self.farm = self._farm(org)
        self.species = Species.objects.get(code="bovinos")
        self.breeds = {name: Breed.objects.get_or_create(species=self.species, name=name)[0]
                       for name in ["Girolando", "Holandês", "Jersey", "Gir Leiteiro"]}
        self.window_start = self.today - timedelta(days=options["days"])
        self.total_days = set(CattleMilkDailyTotal.objects.filter(farm=self.farm, date__gte=self.window_start).values_list("date", flat=True))
        self.stats = {}
        with transaction.atomic():
            self._herd(options["cows"], options["heifers"])
            self._milkings()
            self._sanitary()
            self._clinical()
            self._weights()
            self._grazing()
            self._costs(org)
        # Services open their own atomic blocks and validate the ledger in date order.
        self._tank()
        self._exits()
        for key, value in self.stats.items():
            self.stdout.write(f"{key}: {value}")
        self.stdout.write(self.style.SUCCESS(f"Rebanho leiteiro sintético criado em {org.name} · {self.farm.name}."))

    # ---------------------------------------------------------------- context
    def _organization(self, value):
        try:
            return Organization.objects.get(pk=uuid.UUID(value))
        except (ValueError, Organization.DoesNotExist):
            org = Organization.objects.filter(name=value).first()
            if not org:
                raise CommandError("Organização não encontrada.")
            return org

    def _user(self, org, email):
        users = get_user_model().objects.filter(organization=org, role__in=["admin", "manager"], is_active=True)
        user = users.filter(email=email).first() if email else users.order_by("role", "date_joined").first()
        if not user:
            raise CommandError("A organização precisa de um admin ou gerente ativo para assinar os lançamentos.")
        return user

    def _farm(self, org):
        farm = Farm.objects.filter(organization=org, animals__cattle_purpose="dairy").distinct().first() or Farm.objects.filter(organization=org).first()
        if not farm:
            raise CommandError("A organização não tem fazenda.")
        return farm

    def _count(self, key, amount=1):
        self.stats[key] = self.stats.get(key, 0) + amount

    # ---------------------------------------------------------------- herd
    def _batch(self, code, name, category, phase=None):
        return AnimalBatch.objects.get_or_create(
            farm=self.farm, batch_code=code,
            defaults={"species": self.species, "cattle_purpose": "dairy", "name": name, "category": category, "phase": phase,
                      "entry_date": self.today - timedelta(days=400), "origin": AnimalBatch.Origin.BORN, "gender": "F"},
        )[0]

    def _animal(self, identifier, *, name, gender, category, birth, breed, batch, status="em_preparo", parity=0, lactating=False,
                weight=None, dam=None, sire=None, sire_name="", origin="born", entry=None):
        animal = Animal.objects.create(
            farm=self.farm, species=self.species, breed=self.breeds[breed], batch=batch, cattle_purpose="dairy",
            identifier=identifier, birth_date=birth, entry_date=entry or birth, gender=gender, category=category,
            reproductive_status=status, initial_weight_kg=weight, current_weight_kg=weight, birth_count=parity,
            dam_ref=dam, sire_ref=sire, sire_name=sire_name, data={"seed": SEED},
        )
        CattleAnimalProfile.objects.create(
            animal=animal, name=name, dairy_aptitude=True, is_lactating=lactating, origin=origin,
            supplier="Fazenda Santa Rita" if origin == "purchased" else "", management_group=batch.name if batch else "",
            coat_color=self.rand.choice(["Preta e branca", "Malhada", "Baia", "Chumbada", "Vermelha"]),
        )
        self._count("animais")
        return animal

    def _herd(self, cows, heifers):
        rand, today = self.rand, self.today
        self.lots = {
            "high": self._batch("LEITE-ALTA", "Lactação · alta produção", "Vaca"),
            "low": self._batch("LEITE-BAIXA", "Lactação · baixa produção", "Vaca"),
            "dry": self._batch("SECAS", "Vacas secas e pré-parto", "Vaca"),
            "heifer": self._batch("NOVILHAS", "Novilhas", "Novilha"),
            "calf": self._batch("BEZERRAS", "Bezerreiro", "Bezerro", AnimalBatch.Phase.CRECHE),
        }
        self.bulls = [self._animal(code, name=name, gender="M", category="Touro", birth=today - timedelta(days=rand.randint(1300, 2200)),
                                   breed=breed, batch=None, status="ativa", weight=d2(rand.randint(780, 980)))
                      for code, name, breed in BULLS]
        self.cows = []
        names = iter(NAMES * 3)
        for index in range(cows):
            parity = rand.choices([1, 2, 3, 4, 5], weights=[30, 28, 20, 14, 8])[0]
            # Lactation stage: 82% milking (3–330 days in milk), 18% dry and close to calving.
            dry = index % 11 in (3, 8)
            dim = rand.randint(305, 340) if dry else rand.choice([rand.randint(3, 45), rand.randint(46, 120), rand.randint(121, 300)])
            calving = today - timedelta(days=dim)
            age = 730 + parity * 400 + rand.randint(0, 120)
            breed = rand.choices(["Girolando", "Holandês", "Jersey", "Gir Leiteiro"], weights=[55, 25, 12, 8])[0]
            cow = self._animal(f"LV-{index + 1:03d}", name=next(names), gender="F", category="Vaca", birth=today - timedelta(days=age),
                               breed=breed, batch=None, parity=parity - 1, weight=d2(rand.randint(430, 640)),
                               origin="purchased" if index % 9 == 0 else "born",
                               entry=today - timedelta(days=age if index % 9 else rand.randint(400, 900)))
            factor = {"Holandês": 1.25, "Girolando": 1.0, "Jersey": 0.8, "Gir Leiteiro": 0.7}[breed] * rand.uniform(0.75, 1.2)
            dry_off = rand.randint(270, 300) if dry else None
            self.cows.append({"animal": cow, "calving": calving, "dim": dim, "parity": parity, "factor": factor, "dry_off": dry_off})
            self._calving(cow, calving, parity)
            self._reproduction(self.cows[-1])
        for cow in self.cows:
            animal = cow["animal"]
            lactating = cow["dry_off"] is None
            animal.batch = self.lots["dry"] if not lactating else self.lots["high"] if cow["dim"] < 150 and cow["factor"] > 0.95 else self.lots["low"]
            animal.save(update_fields=["batch", "updated_at"])
            CattleAnimalProfile.objects.filter(animal=animal).update(
                is_lactating=lactating, historical_birth_count=cow["parity"], historical_last_birth_date=cow["calving"],
                management_group=animal.batch.name)
        self._heifers(heifers, names)
        for lot in self.lots.values():
            lot.quantity = Animal.objects.filter(batch=lot, status="active").count()
            lot.save(update_fields=["quantity", "updated_at"])

    def _calving(self, cow, calving, parity):
        """Last calving with its mating and pregnancy; a calf is registered when it is still on the farm."""
        rand = self.rand
        mating_day = calving - timedelta(days=GESTATION + rand.randint(-4, 4))
        natural = rand.random() < 0.25
        mating = Mating.objects.create(
            female=cow, sire=rand.choice(self.bulls) if natural else None, sire_info="" if natural else rand.choice(SEMEN),
            mating_date=mating_day, mating_type="natural" if natural else rand.choice(["ai", "iatf"]), status="confirmed",
            expected_birth_date=mating_day + timedelta(days=GESTATION), expected_diagnosis_date=mating_day + timedelta(days=30))
        pregnancy = Pregnancy.objects.create(mating=mating, female=cow, start_date=mating_day, expected_birth_date=mating_day + timedelta(days=GESTATION))
        stillborn = rand.random() < 0.04
        Birth.objects.create(pregnancy=pregnancy, female=cow, birth_date=calving, live_born=0 if stillborn else 1, stillborn=1 if stillborn else 0,
                             expected_weaning_days=75, notes="Parto assistido" if rand.random() < 0.15 else "")
        self._count("partos")
        days = (self.today - calving).days
        if stillborn or days > 240:
            return
        female = rand.random() < 0.5
        calf_name = rand.choice(NAMES) if female else ""
        calf = self._animal(
            f"BZ-{cow.identifier[3:]}", name=calf_name, gender="F" if female else "M", category="Bezerro", birth=calving,
            breed=cow.breed.name, batch=self.lots["calf"] if female else None, weight=d2(rand.randint(28, 42)), dam=cow,
            sire=mating.sire, sire_name=mating.sire_info)
        CattleAnimalProfile.objects.filter(animal=calf).update(
            birth_weight_kg=calf.initial_weight_kg, weaning_date=calving + timedelta(days=75) if days >= 75 else None)
        if not female:
            self._count("bezerros machos")

    def _reproduction(self, cow):
        """Current service after the last calving, by days in milk."""
        rand, animal, dim = self.rand, cow["animal"], cow["dim"]
        calving = cow["calving"]
        status = "lactante"
        if cow["dry_off"] is not None or dim > 95 and rand.random() < 0.85:
            # Pregnant: some needed a second service.
            first = calving + timedelta(days=rand.randint(50, 80))
            if cow["dry_off"] is None and rand.random() < 0.35:
                Mating.objects.create(female=animal, sire_info=rand.choice(SEMEN), mating_date=first, mating_type="ai", status="failed",
                                      expected_diagnosis_date=first + timedelta(days=30), notes="DG negativo")
                self._count("coberturas sem prenhez")
                first += timedelta(days=21)
            if cow["dry_off"] is not None:
                # Dry cows calve in the next 2–8 weeks.
                first = self.today + timedelta(days=rand.randint(12, 58)) - timedelta(days=GESTATION)
            if first + timedelta(days=30) > self.today:
                status = self._pending(animal, first)
            else:
                mating = Mating.objects.create(female=animal, sire_info=rand.choice(SEMEN), mating_date=first, mating_type=rand.choice(["ai", "iatf"]),
                                               status="confirmed", expected_birth_date=first + timedelta(days=GESTATION), expected_diagnosis_date=first + timedelta(days=30))
                Pregnancy.objects.create(mating=mating, female=animal, start_date=first, expected_birth_date=first + timedelta(days=GESTATION))
                status = "gestante"
                self._count("gestações em andamento")
        elif dim > 55:
            if rand.random() < 0.55:
                status = self._pending(animal, self.today - timedelta(days=rand.randint(5, 40)))
            else:
                status = "vazia"
                heat = self.today - timedelta(days=rand.randint(2, 19))
                HeatRecord.objects.create(animal=animal, heat_number=1, heat_date=heat, notes="Cio observado na ordenha")
                self._count("cios")
        Animal.objects.filter(pk=animal.pk).update(reproductive_status=status, category="Vaca")

    def _pending(self, animal, day):
        Mating.objects.create(female=animal, sire_info=self.rand.choice(SEMEN), mating_date=day, mating_type=self.rand.choice(["ai", "iatf"]),
                              status="pending_dg", expected_diagnosis_date=day + timedelta(days=30), expected_birth_date=day + timedelta(days=GESTATION))
        self._count("aguardando diagnóstico")
        return "coberta"

    def _heifers(self, count, names):
        rand = self.rand
        self.heifers = []
        for index in range(count):
            age = rand.randint(420, 800)
            heifer = self._animal(f"NV-{index + 1:03d}", name=next(names), gender="F", category="Novilha", birth=self.today - timedelta(days=age),
                                  breed=rand.choice(["Girolando", "Girolando", "Holandês", "Jersey"]), batch=self.lots["heifer"],
                                  weight=d2(rand.randint(260, 420)))
            self.heifers.append(heifer)
            if age < 450:
                continue
            roll = rand.random()
            if roll < 0.45:
                day = self.today - timedelta(days=rand.randint(40, 200))
                mating = Mating.objects.create(female=heifer, sire_info=rand.choice(SEMEN), mating_date=day, mating_type="iatf", status="confirmed",
                                               expected_birth_date=day + timedelta(days=GESTATION), expected_diagnosis_date=day + timedelta(days=30))
                Pregnancy.objects.create(mating=mating, female=heifer, start_date=day, expected_birth_date=day + timedelta(days=GESTATION))
                Animal.objects.filter(pk=heifer.pk).update(reproductive_status="gestante")
                self._count("gestações em andamento")
            elif roll < 0.65:
                Animal.objects.filter(pk=heifer.pk).update(reproductive_status=self._pending(heifer, self.today - timedelta(days=rand.randint(8, 35))))
            else:
                HeatRecord.objects.create(animal=heifer, heat_number=1, heat_date=self.today - timedelta(days=rand.randint(1, 15)))
                Animal.objects.filter(pk=heifer.pk).update(reproductive_status="pronta")
                self._count("cios")

    # ---------------------------------------------------------------- milk
    def _treatments(self):
        """Mastitis treatments (milk withdrawal), some still in force today."""
        if hasattr(self, "_mastitis"):
            return self._mastitis
        milking = [c for c in self.cows if c["dry_off"] is None and c["dim"] > 10]
        chosen = self.rand.sample(milking, min(10, len(milking)))
        offsets = [1, 2, 3, 6, 12, 20, 33, 47, 61, 80]
        self._mastitis = [(c, self.today - timedelta(days=offset)) for c, offset in zip(chosen, offsets)]
        return self._mastitis

    def _milkings(self):
        rand = self.rand
        withdrawal = {}
        for cow, day in self._treatments():
            for offset in range(0, 6):
                withdrawal[(cow["animal"].pk, day + timedelta(days=offset))] = "Carência de antibiótico (mastite)"
        leaving = {a.pk: exit_day for a, exit_day in self._leavers()}
        rows = []
        day = self.window_start
        self.produced = {}
        while day < self.today:
            if day not in self.total_days:
                for cow in self.cows:
                    t = (day - cow["calving"]).days
                    if t < 0 or (cow["dry_off"] is not None and t > cow["dry_off"]) or day >= leaving.get(cow["animal"].pk, self.today):
                        continue
                    t = max(t, 1)
                    daily = 13.5 * cow["factor"] * t ** 0.2 * math.exp(-0.0042 * t) * rand.uniform(0.9, 1.1)
                    reason = "Colostro" if t <= 4 else withdrawal.get((cow["animal"].pk, day), "")
                    for session, share in (("morning", 0.56), ("afternoon", 0.44)):
                        liters = d2(max(daily * share, 1.2))
                        rows.append(CattleMilkRecord(animal=cow["animal"], date=day, session=session, liters=liters,
                                                     discarded_liters=liters if reason else Decimal("0"), discard_reason=reason))
                        usable = Decimal("0") if reason else liters
                        self.produced[day] = self.produced.get(day, Decimal("0")) + usable
            day += timedelta(days=1)
        CattleMilkRecord.objects.bulk_create(rows, batch_size=2000)
        self._count("ordenhas", len(rows))

    # ---------------------------------------------------------------- health
    def _management(self, day, description, animals, *, milk_days=0, meat_days=0, next_days=None, treatment="other", notes=""):
        management = CattleManagement.objects.create(
            farm=self.farm, kind="sanitary", date=day, description=description, responsible=VET, treatment_type=treatment,
            milk_withdrawal_until=day + timedelta(days=milk_days) if milk_days else None,
            meat_withdrawal_until=day + timedelta(days=meat_days) if meat_days else None,
            next_procedure_date=day + timedelta(days=next_days) if next_days else None, notes=notes,
            status="confirmed", created_by=self.user, confirmed_by=self.user, confirmed_at=timezone.now(),
            follow_up_status="pending" if next_days and day + timedelta(days=next_days) >= self.today - timedelta(days=10) else "done" if next_days else "pending")
        CattleManagementEntry.objects.bulk_create([CattleManagementEntry(management=management, animal=a) for a in animals])
        self._count("manejos sanitários")
        return management

    def _sanitary(self):
        rand, today = self.rand, self.today
        for cow, day in self._treatments():
            quarter = rand.choice(["anterior direito", "anterior esquerdo", "posterior direito", "posterior esquerdo"])
            self._management(day, f"Mastite clínica · quarto {quarter}", [cow["animal"]], milk_days=5, meat_days=10, next_days=3,
                             notes="Antibiótico intramamário por 3 dias. Leite descartado durante a carência.")
            HealthRecord.objects.create(farm=self.farm, animal=cow["animal"], treatment_type="medication", application_date=day,
                                        description=f"Tratamento de mastite clínica ({quarter})", veterinary=VET)
        adults = [c["animal"] for c in self.cows] + self.heifers
        calves = list(Animal.objects.filter(farm=self.farm, data__seed=SEED, category="Bezerro"))
        campaigns = [
            (today - timedelta(days=150), "Vacinação contra clostridioses", adults, "Polivalente clostridial", "reforco", 5),
            (today - timedelta(days=75), "Vacinação contra leptospirose", adults, "Leptospirose", "reforco", 2),
            (today - timedelta(days=30), "Vacinação reprodutiva (IBR/BVD)", [c["animal"] for c in self.cows if c["dry_off"] is None], "IBR/BVD", "reforco", 5),
        ]
        females = [c for c in calves if c.gender == "F" and 90 <= (today - c.birth_date).days <= 240]
        if females:
            campaigns.append((today - timedelta(days=20), "Vacinação contra brucelose (B19)", females, "Brucelose B19", "unica", 2))
        for day, description, animals, vaccine, dose, ml in campaigns:
            self._management(day, description, animals, next_days=180 if dose == "reforco" else None)
            VaccinationRecord.objects.bulk_create([
                VaccinationRecord(farm=self.farm, species=self.species, animal=a, vaccine_name=vaccine, application_date=day, dose_type=dose,
                                  dosage_ml=Decimal(ml), applicator=VET, batch_number=f"VAC-{day:%y%m}",
                                  next_dose_date=day + timedelta(days=180) if dose == "reforco" else None)
                for a in animals])
            self._count("vacinações", len(animals))
        self._management(today - timedelta(days=40), "Vermifugação de novilhas e bezerras", self.heifers + females, meat_days=35, next_days=90)
        self._management(today - timedelta(days=9), "Casqueamento preventivo", rand.sample([c["animal"] for c in self.cows], 12), treatment="surgery")
        self._management(today - timedelta(days=4), "Exame de brucelose e tuberculose", rand.sample(adults, 20), treatment="exam", next_days=12)

    def _clinical(self):
        rand = self.rand
        cases = [
            ("diagnosis", "Claudicação no membro posterior esquerdo", ["claudicação", "apoio reduzido"], "moderate", "improving"),
            ("treatment", "Retenção de placenta após o parto", ["febre", "corrimento"], "moderate", "recovered"),
            ("consultation", "Queda brusca de produção", ["apatia", "baixa ingestão"], "mild", "stable"),
            ("diagnosis", "Pneumonia em bezerra", ["tosse", "secreção nasal", "febre"], "severe", "improving"),
            ("follow_up", "Revisão de mastite crônica", ["grumos no leite"], "mild", "no_improvement"),
            ("diagnosis", "Hipocalcemia pós-parto", ["tremores", "decúbito"], "critical", "recovered"),
        ]
        calves = list(Animal.objects.filter(farm=self.farm, data__seed=SEED, category="Bezerro", gender="F")[:3])
        for index, (kind, note, symptoms, severity, improvement) in enumerate(cases):
            animal = calves[0] if "bezerra" in note and calves else rand.choice(self.cows)["animal"]
            day = self.today - timedelta(days=rand.randint(1, 50))
            recovered = improvement == "recovered"
            ClinicalRecord.objects.create(
                farm=self.farm, animal=animal, batch=animal.batch, record_type=kind, record_date=day, symptoms_observed=symptoms,
                clinical_notes=note, body_temperature=Decimal(str(round(rand.uniform(38.4, 40.8), 1))), severity=severity,
                prescribed_medications=[{"name": "Anti-inflamatório", "dose": "20 mL", "days": 3}], followup_date=day + timedelta(days=7),
                improvement_status=improvement, outcome="cured" if recovered else "pending", outcome_date=day + timedelta(days=6) if recovered else None,
                veterinarian=VET, is_critical=severity == "critical" and not recovered)
            self._count("registros clínicos")

    def _weights(self):
        rand, today = self.rand, self.today
        rows = []
        young = list(Animal.objects.filter(farm=self.farm, data__seed=SEED, category__in=["Bezerro", "Novilha"]))
        for animal in young:
            for months in (3, 2, 1, 0):
                day = today - timedelta(days=months * 30 + rand.randint(1, 5))
                age = (day - animal.birth_date).days
                if age < 0:
                    continue
                weight = 35 + age * rand.uniform(0.62, 0.78)
                rows.append(WeightRecord(farm=self.farm, species=self.species, animal=animal, weighing_date=day, weight_kg=Decimal(str(round(weight, 1)))))
        for cow in self.cows:
            day = today - timedelta(days=rand.randint(5, 60))
            rows.append(WeightRecord(farm=self.farm, species=self.species, animal=cow["animal"], weighing_date=day,
                                     weight_kg=Decimal(str(round(rand.uniform(440, 650), 1))), notes="Escore corporal 3,0"))
        WeightRecord.objects.bulk_create(rows, batch_size=1000)
        latest = {}
        for row in sorted(rows, key=lambda r: r.weighing_date):
            latest[row.animal_id] = row.weight_kg
        for pk, weight in latest.items():
            Animal.objects.filter(pk=pk).update(current_weight_kg=weight)
        self._count("pesagens", len(rows))

    def _grazing(self):
        pastures = {p.name: p for p in CattlePasture.objects.filter(farm=self.farm)}
        for name, area in (("Piquete Leite 1", "4.5"), ("Piquete Leite 2", "4.0"), ("Piquete Leite 3", "5.2"), ("Pasto das Secas", "8.0")):
            if name not in pastures:
                pastures[name] = CattlePasture.objects.create(farm=self.farm, name=name, area_ha=Decimal(area), max_stocking_ua_ha=Decimal("4.5"),
                                                              availability="available")
        plan = [("high", ["Piquete Leite 3", "Piquete Leite 1"]), ("low", ["Piquete Leite 1", "Piquete Leite 2"]), ("dry", ["Pasto das Secas"]),
                ("heifer", ["Piquete Leite 2", "Pasto das Secas"])]
        for lot, names in plan:
            batch = self.lots[lot]
            if CattleGrazing.objects.filter(batch=batch, exit_date__isnull=True).exists():
                continue
            start = self.today - timedelta(days=60)
            for index, name in enumerate(names):
                last = index == len(names) - 1
                exit_day = None if last else start + timedelta(days=30)
                CattleGrazing.objects.create(pasture=pastures[name], batch=batch, entry_date=start, exit_date=exit_day)
                self._count("pastejos")
                if exit_day:
                    start = exit_day
        CattlePasture.objects.filter(pk=pastures["Piquete Leite 1"].pk).update(availability="resting", availability_reason="Rebrota após pastejo")

    def _costs(self, org):
        DairyMilkCostSetting.objects.get_or_create(organization=org, farm=None, defaults={
            "labor": Decimal("14500"), "energy": Decimal("2800"), "veterinary": Decimal("1900"), "maintenance": Decimal("950"),
            "other": Decimal("600"), "updated_by": self.user})

    # ---------------------------------------------------------------- tank and exits
    def _tank(self):
        """Daily receipt of the usable milk and daily delivery at a monthly price; yesterday's milk stays in the tank."""
        rand = self.rand
        tank = milk_tanks.farm_tank(self.farm)
        pending = Decimal("0")
        for index, day in enumerate(sorted(self.produced)):
            liters = d2(self.produced[day])
            if liters <= 0:
                continue
            milk_tanks.move_milk(self.user, {"tank": tank, "kind": "production", "date": day, "liters": liters,
                                             "request_key": uuid.uuid5(uuid.NAMESPACE_URL, f"{SEED}:{tank.pk}:production:{day}")})
            self._count("entradas no tanque")
            pending += liters
            if day < self.today - timedelta(days=1):
                discard = d2(rand.uniform(4, 12)) if index % 9 == 4 else Decimal("0")
                price = Decimal("2.35") + Decimal(day.month % 4) * Decimal("0.07")
                milk_tanks.deliver_milk(self.user, {
                    "tank": tank, "date": day, "liters": pending - discard, "buyer": BUYER, "driver": rand.choice(["Carlos", "Valdir", "Josué"]),
                    "vehicle": "QRT-4B21", "document": f"NF {4100 + index}", "unit_price": price, "discarded_liters": discard,
                    "notes": "Leite ácido na plataforma" if discard else "",
                    "request_key": uuid.uuid5(uuid.NAMESPACE_URL, f"{SEED}:{tank.pk}:delivery:{day}")})
                self._count("entregas com recebível")
                pending = Decimal("0")
            if day.weekday() == 0:
                positive = index == 15
                milk_tanks.record_quality(self.user, {
                    "tank": tank, "date": day, "sample": f"Amostra {day:%d/%m}", "temperature_c": d2(rand.uniform(3.2, 4.4)),
                    "fat_percent": d2(rand.uniform(3.4, 4.1)), "protein_percent": d2(rand.uniform(3.0, 3.4)),
                    "scc": rand.randint(180_000, 520_000), "tbc": rand.randint(12_000, 95_000), "antibiotics": "positive" if positive else "negative",
                    "notes": "Resultado positivo: lote retido e descartado" if positive else "",
                    "request_key": uuid.uuid5(uuid.NAMESPACE_URL, f"{SEED}:{tank.pk}:quality:{day}")})
                self._count("análises de qualidade")

    def _leavers(self):
        """Two low-yield late-lactation cows sold 3 days ago and one culled 2 days ago (no withdrawal in force)."""
        if not hasattr(self, "_leaving"):
            treated = {c["animal"].pk for c, _ in self._treatments()}
            candidates = [c["animal"] for c in self.cows if c["dry_off"] is None and c["dim"] > 200 and c["animal"].pk not in treated][:3]
            self._leaving = [(a, self.today - timedelta(days=3 if i < 2 else 2)) for i, a in enumerate(candidates)] if len(candidates) == 3 else []
        return self._leaving

    def _exits(self):
        """Sale and cull through the same commands the app uses."""
        leaving = self._leavers()
        if not leaving:
            return
        candidates = [a for a, _ in leaving]
        dairy_sales.sell(self.user, {"animals": [a.pk for a in candidates[:2]], "date": self.today - timedelta(days=3), "buyer": "Frigorífico Vale do Rio",
                                     "reason": "low_production", "reason_other": "", "amount": Decimal("8400.00"), "notes": "Venda para abate",
                                     "request_key": uuid.uuid5(uuid.NAMESPACE_URL, f"{SEED}:sale:{self.farm.pk}")})
        self._count("vendas de vacas", 2)
        commands.cull_animal(candidates[2], {"date": self.today - timedelta(days=2), "reason": "reproductive", "notes": "Repetição de cio"})
        self._count("descartes", 1)
