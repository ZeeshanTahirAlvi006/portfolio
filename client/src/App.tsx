import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { IProfile, IProject } from './types';
import { api } from './services/api';
import { useAuth } from './context/AuthContext';
import { Footer } from './components/layout/Footer';
import { HeroLoadReport, HeroSection } from './components/portfolio/HeroSection';
import { IntroPreloader } from './components/portfolio/IntroPreloader';
import { FeaturedProject } from './components/portfolio/FeaturedProject';
import { ProjectsGrid } from './components/portfolio/ProjectsGrid';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { syncPortfolioSeo } from './utils/seo';

const ProjectModal = lazy(() =>
  import('./components/portfolio/ProjectModal').then((m) => ({ default: m.ProjectModal }))
);
const AdminLoginModal = lazy(() =>
  import('./components/admin/AdminLoginModal').then((m) => ({ default: m.AdminLoginModal }))
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);

export function App() {
  const { isAuthenticated } = useAuth();
  const [profile, setProfile] = useState<IProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [projects, setProjects] = useState<IProject[]>([]);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [topProject, setTopProject] = useState<IProject | null>(null);
  const [selectedProject, setSelectedProject] = useState<IProject | null>(null);
  const [profileLoading, setProfileLoading] = useState<boolean>(true);
  const [projectsLoading, setProjectsLoading] = useState<boolean>(true);
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Dedicated URL route for Admin CMS (/admin or #admin)
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => {
    return window.location.pathname === '/admin' || window.location.hash === '#admin';
  });

  const [startedWithIntro] = useState<boolean>(() => {
    return !(window.location.pathname === '/admin' || window.location.hash === '#admin');
  });
  const [showIntro, setShowIntro] = useState<boolean>(startedWithIntro);
  const [heroLoad, setHeroLoad] = useState<HeroLoadReport>({
    status: startedWithIntro ? 'loading' : 'ready',
  });
  const [introAttempt, setIntroAttempt] = useState<number>(0);
  const [heroRevealed, setHeroRevealed] = useState<boolean>(!startedWithIntro);

  const fetchProfile = useCallback(async () => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const profileRes = await api.getProfile();
      if (profileRes.data) {
        setProfile(profileRes.data);
      } else {
        setProfile(null);
        setProfileError('Unable to load portfolio profile. Check API connectivity and retry.');
      }
    } catch (err) {
      console.error('Error fetching portfolio profile:', err);
      setProfile(null);
      setProfileError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to load portfolio profile. Check API connectivity and retry.'
      );
    } finally {
      setProfileLoading(false);
    }
  }, []);

  const fetchProjectsData = useCallback(async () => {
    setProjectsLoading(true);
    setProjectsError(null);
    try {
      const [projectsRes, topProjectRes] = await Promise.allSettled([
        api.getProjects(),
        api.getTopProject(),
      ]);

      if (projectsRes.status === 'fulfilled' && projectsRes.value.data) {
        setProjects(projectsRes.value.data);
      } else {
        setProjects([]);
        setProjectsError('Unable to load GitHub repositories. Check API connectivity and retry.');
      }

      if (topProjectRes.status === 'fulfilled' && topProjectRes.value.data) {
        setTopProject(topProjectRes.value.data);
      } else {
        setTopProject(null);
      }
    } catch (err) {
      console.error('Error fetching portfolio projects:', err);
      setProjects([]);
      setTopProject(null);
      setProjectsError('Unable to load GitHub repositories. Check API connectivity and retry.');
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    await Promise.all([fetchProfile(), fetchProjectsData()]);
  }, [fetchProfile, fetchProjectsData]);

  const handleIntroRetry = useCallback(() => {
    setHeroLoad({ status: 'loading' });
    setIntroAttempt((n) => n + 1);
    void fetchProfile();
  }, [fetchProfile]);

  useEffect(() => {
    void fetchData();

    // Listen to browser navigation changes
    const handleLocationChange = () => {
      setIsAdminRoute(
        window.location.pathname === '/admin' || window.location.hash === '#admin'
      );
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, [fetchData]);

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    el.inert = Boolean(showIntro && !isAdminRoute);
  }, [showIntro, isAdminRoute]);

  useEffect(() => {
    syncPortfolioSeo(profile);
  }, [profile]);

  const closeAdmin = () => {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
  };

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col font-sans selection:bg-accent selection:text-accent-ink">
      {showIntro && !isAdminRoute && (
        <IntroPreloader
          key={introAttempt}
          heroLoad={heroLoad}
          onRetry={handleIntroRetry}
          onRevealStart={() => {
            setHeroRevealed(true);
          }}
          onComplete={() => setShowIntro(false)}
        />
      )}

      {/* Main Portfolio Sections (inert while intro/fallback overlay is active) */}
      <div ref={contentRef} className="flex-1 flex flex-col">
        <main className="flex-1">
          <ErrorBoundary>
            <HeroSection
              profile={profile}
              topProject={topProject}
              projects={projects}
              loading={profileLoading}
              error={profileError}
              revealed={heroRevealed}
              fromIntro={startedWithIntro}
              retryNonce={introAttempt}
              onLoadStatusChange={setHeroLoad}
              onSelectProject={(p) => setSelectedProject(p)}
              onRetry={fetchProfile}
            />
          </ErrorBoundary>

          <FeaturedProject
            project={topProject}
            onSelectProject={(p) => setSelectedProject(p)}
          />

          <ProjectsGrid
            projects={projects}
            loading={projectsLoading}
            error={projectsError}
            onRetry={fetchProjectsData}
            onSelectProject={(p) => setSelectedProject(p)}
          />
        </main>

        {/* Footer */}
        <Footer
          socialLinks={profile?.socialLinks}
          fullName={profile?.fullName}
        />
      </div>

      {/* Project Detail Modal */}
      {selectedProject && (
        <Suspense fallback={null}>
          <ProjectModal
            project={selectedProject}
            onClose={() => setSelectedProject(null)}
          />
        </Suspense>
      )}

      {/* Admin CMS (Accessible exclusively via /admin or #admin URL endpoint) */}
      {isAdminRoute && (
        <Suspense fallback={null}>
          {isAuthenticated ? (
            <AdminDashboard
              onClose={closeAdmin}
              onRefreshData={fetchData}
            />
          ) : (
            <AdminLoginModal
              isOpen={true}
              onClose={closeAdmin}
              onSuccess={() => {
                // Switches to AdminDashboard automatically once authenticated
              }}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}

export default App;
