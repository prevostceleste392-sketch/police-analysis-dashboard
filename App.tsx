import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/Layout";
import DashboardPage from "@/pages/Dashboard";
import ReportPage from "@/pages/Report";
import DataPage from "@/pages/Data";
import RulesPage from "@/pages/Rules";
import DistrictsPage from "@/pages/Districts";
import HistoryPage from "@/pages/History";
import AboutPage from "@/pages/About";
import AnalysisPage from "@/pages/Analysis";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false },
  },
});

function Router() {
  return (
    <Layout>
      <Switch>
        <Route path="/" component={DashboardPage} />
        <Route path="/report" component={ReportPage} />
        <Route path="/data" component={DataPage} />
        <Route path="/rules" component={RulesPage} />
        <Route path="/districts" component={DistrictsPage} />
        <Route path="/history" component={HistoryPage} />
        <Route path="/about" component={AboutPage} />
        <Route path="/analysis" component={AnalysisPage} />
        <Route component={NotFound} />
      </Switch>
    </Layout>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster richColors position="top-right" />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
