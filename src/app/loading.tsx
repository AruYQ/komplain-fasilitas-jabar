import { FeedListSkeleton } from '@/components/ui/Skeleton';

export default function Loading() {
  return <FeedListSkeleton count={4} showTrending />;
}
