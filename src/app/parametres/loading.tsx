import { SectionLoading } from "@/components/SectionLoading";

export default function LoadingSettings() {
  return <SectionLoading title="Paramètres" status="Chargement des paramètres…" layout="cards" count={4} />;
}
