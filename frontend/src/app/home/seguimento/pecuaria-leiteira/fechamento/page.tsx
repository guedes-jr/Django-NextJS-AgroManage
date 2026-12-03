import { redirect } from "next/navigation";

/** The monthly milk closing was removed from Pecuária leiteira: old links return to the segment home. */
export default function Page() {
  redirect("/home/seguimento/pecuaria-leiteira");
}
