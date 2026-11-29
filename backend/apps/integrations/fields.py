"""Declarative configuration fields.

Each provider declares its fields once. The backend validates only the fields required by
the options chosen (for example the enabled payment methods), and ``/platform`` renders the
form from :func:`schema` instead of a hand-written form per provider.
"""
from dataclasses import asdict, dataclass, field
from typing import Any

KINDS = ("text", "secret", "url", "email", "number", "boolean", "select", "multiselect", "textarea")


@dataclass(frozen=True)
class Field:
    key: str
    label: str
    kind: str = "text"
    required: bool = True
    help: str = ""
    choices: tuple[tuple[str, str], ...] = ()
    default: Any = None
    # {"option_key": ("value", ...)}: the field applies when any listed value is selected.
    depends_on: dict[str, tuple[str, ...]] = field(default_factory=dict)
    # Options are chosen before the provider and drive which fields apply (e.g. methods).
    is_option: bool = False

    def __post_init__(self):
        if self.kind not in KINDS:
            raise ValueError(f"Tipo de campo inválido: {self.kind}")

    @property
    def secret(self):
        return self.kind == "secret"

    def applies(self, options):
        for option_key, values in self.depends_on.items():
            selected = options.get(option_key)
            selected = set(selected) if isinstance(selected, (list, tuple, set)) else {selected}
            if not selected & set(values):
                return False
        return True

    def to_dict(self):
        data = asdict(self)
        data["choices"] = [{"value": value, "label": label} for value, label in self.choices]
        data["depends_on"] = {key: list(values) for key, values in self.depends_on.items()}
        return data


def applicable(fields, options):
    return [item for item in fields if not item.is_option and item.applies(options or {})]


def missing(fields, options, values, secrets):
    """Keys of required fields that apply to ``options`` but have no value."""
    result = []
    for item in applicable(fields, options):
        source = secrets if item.secret else values
        value = source.get(item.key)
        if item.required and (value is None or value == "" or value == []):
            result.append(item.key)
    return result


def schema(fields):
    return [item.to_dict() for item in fields]
