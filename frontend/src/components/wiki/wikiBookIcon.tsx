import { BookOpen, Bird, CalendarDays, CircleDollarSign, Icon, Sprout, Stethoscope, Warehouse, Wheat, type LucideProps } from "lucide-react";
import { barn, pigHead } from "@lucide/lab";
import type { ComponentType } from "react";
import { BullIcon, LactationIcon } from "@/components/cattle/CattleIcons";

type WikiIcon = { icon: ComponentType<LucideProps>; tone: string };
const PigIcon = (props: LucideProps) => <Icon iconNode={pigHead} {...props}/>;
const BarnIcon = (props: LucideProps) => <Icon iconNode={barn} {...props}/>;

// Same segment icons and tones as the system sidebar (AppSidebar), matched by the book name.
const RULES: [RegExp, WikiIcon][] = [
  [/su[ií]n|porc|matriz|leit[aã]o/i, { icon: PigIcon, tone: "rose" }],
  [/planta|lavoura|cultur|colheit|safra|agr[ií]col/i, { icon: Sprout, tone: "lime" }],
  [/leite|leiteir|ordenh/i, { icon: LactationIcon, tone: "cyan" }],
  [/gado|corte|bovin/i, { icon: BullIcon, tone: "amber" }],
  [/trato|ra[cç][aã]o|nutri/i, { icon: Wheat, tone: "amber" }],
  [/ave|frango|galinh/i, { icon: Bird, tone: "sky" }],
  [/veterin|sanid|cl[ií]nic/i, { icon: Stethoscope, tone: "teal" }],
  [/estoque|insumo/i, { icon: Warehouse, tone: "orange" }],
  [/financ|cobran|pagament/i, { icon: CircleDollarSign, tone: "gold" }],
  [/estrutura|fazenda|m[aá]quin/i, { icon: BarnIcon, tone: "earth" }],
  [/agenda|tarefa/i, { icon: CalendarDays, tone: "blue" }],
];

export function wikiBookIcon(name: string): WikiIcon {
  return RULES.find(([pattern]) => pattern.test(name))?.[1] ?? { icon: BookOpen, tone: "emerald" };
}

export function WikiBookIcon({ name, size = 15 }: { name: string; size?: number }) {
  const { icon: Glyph, tone } = wikiBookIcon(name);
  return <span className={`wiki-book-icon tone-${tone}`} aria-hidden="true"><Glyph size={size}/></span>;
}
