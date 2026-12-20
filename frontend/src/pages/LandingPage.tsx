import LandingHeader from "../components/landing/LandingHeader";
import HeroSection from "../components/landing/HeroSection";
import CategorySection from "../components/landing/CategorySection";
import JobBoardSection from "../components/landing/JobBoardSection";
import { useLatestPublicJobs } from "../hooks/usePublicJobs";
import FeatureSection from "../components/landing/FeatureSection";
import AiFeatureSection from "../components/landing/AiFeatureSection";
import ProcessSection from "../components/landing/ProcessSection";
import TrustSection from "../components/landing/TrustSection";
import LandingFooter from "../components/landing/LandingFooter";

export default function LandingPage() {
  const latest = useLatestPublicJobs();

  return (
    <div>
      <LandingHeader />
      <HeroSection />
      <CategorySection />
      <JobBoardSection
        latest={latest.data?.data ?? []}
        isLoading={latest.isLoading}
        isError={latest.isError}
        onRetry={() => void latest.refetch()}
      />
      <FeatureSection />
      <AiFeatureSection />
      <ProcessSection />
      <TrustSection />
      <LandingFooter />
    </div>
  );
}
