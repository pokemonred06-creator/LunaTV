import { FestivalViewportChrome } from '@/components/festivals/FestivalViewportChrome';

export default function DashboardPage() {
  return (
    <div className='relative min-h-screen'>
      <FestivalViewportChrome />
      <div className='p-8'>
        <h1 className='text-2xl font-bold mb-4'>Dashboard</h1>
        <p>
          Welcome to the protected dashboard area. Your session is active and
          secure.
        </p>
      </div>
    </div>
  );
}
