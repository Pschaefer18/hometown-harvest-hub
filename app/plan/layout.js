import PlanNav from "@/components/plan/PlanNav";

export default function PlanLayout({ children }) {
  return (
    <div className="wide-page">
      <PlanNav />
      {children}
    </div>
  );
}
