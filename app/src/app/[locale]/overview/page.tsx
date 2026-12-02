import { HeroSection } from "@/components/landing/hero-section";
import { StatsSection } from "@/components/landing/stats-section";
import { FeaturesSection } from "@/components/landing/features-section";
import { Footer } from "@/components/landing/footer";

export default function OverviewPage() {
  return (
    <div className="relative min-h-[calc(100vh-64px)] bg-background">
      <div className="relative z-10">
        <HeroSection />
        <StatsSection />
        <FeaturesSection />
        <Footer />
      </div>
    </div>
  );
}
