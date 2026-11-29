from django.core.management.base import BaseCommand, CommandError

from apps.wiki.bundle import export_bundle


class Command(BaseCommand):
    help = "Exporta artigos da wiki (com imagens e vídeos) para um pacote .zip."

    def add_arguments(self, parser):
        parser.add_argument("slugs", nargs="+")
        parser.add_argument("--out", required=True)

    def handle(self, *args, **options):
        try:
            articles, assets = export_bundle(options["slugs"], options["out"])
        except ValueError as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS(f"{articles} artigo(s) e {assets} mídia(s) em {options['out']}"))
