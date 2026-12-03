"""Creates the missing receivable of priced milk deliveries recorded before deliveries generated it.

Dry run by default: lists what would be created. Use --apply to create the pending titles
(same helper as a new delivery). Cancelled collections and collections without price are ignored.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.livestock.milk_tanks import create_receivable
from apps.livestock.models import MilkTankMovement


class Command(BaseCommand):
    help = "Gera o título a receber das entregas de leite com preço que ainda não têm título."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true", help="Cria os títulos (sem isso, só lista).")
        parser.add_argument("--organization", help="Limita a uma organização (UUID).")
        parser.add_argument("--since", help="Só entregas a partir desta data (AAAA-MM-DD).")

    def handle(self, *args, **options):
        rows = MilkTankMovement.objects.filter(kind="collection", cancelled_at__isnull=True, amount__isnull=False, receivable__isnull=True).select_related("tank__farm__organization", "created_by").order_by("date")
        if options["organization"]:
            rows = rows.filter(tank__farm__organization_id=options["organization"])
        if options["since"]:
            rows = rows.filter(date__gte=options["since"])
        total, count = 0, 0
        for row in rows:
            total += row.amount
            count += 1
            self.stdout.write(f"{row.date} · {row.tank.farm.organization.name} · {row.tank.name} · {row.buyer} · {row.liters} L · R$ {row.amount}")
            if options["apply"]:
                with transaction.atomic():
                    create_receivable(row.created_by, row)
        verb = "Criados" if options["apply"] else "Seriam criados"
        self.stdout.write(self.style.SUCCESS(f"{verb} {count} título(s), total R$ {total}."))
