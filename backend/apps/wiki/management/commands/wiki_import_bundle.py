from django.core.management.base import BaseCommand, CommandError

from apps.wiki.bundle import import_bundle


class Command(BaseCommand):
    help = "Importa e publica artigos de um pacote gerado por wiki_export_bundle."

    def add_arguments(self, parser):
        parser.add_argument("path")
        parser.add_argument("--draft", action="store_true", help="Importa sem publicar.")

    def handle(self, *args, **options):
        try:
            slugs = import_bundle(options["path"], publish=not options["draft"])
        except (ValueError, KeyError) as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(self.style.SUCCESS("Importados: " + ", ".join(slugs)))
