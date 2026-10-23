import { usePageReady } from '../lib/use-page-ready';
import { useSession } from '../lib/client-session';
import { warControlsUrl } from '../lib/war-controls-state';
export default function GuideControls() {
  const session=useSession();
  usePageReady('guide-controls', session.status !== 'loading');
  if(!session.user?.can_edit_guides)return null;
  return <div className="flex justify-center mb-8"><a href={warControlsUrl(import.meta.env.BASE_URL,'/guides/new')} className="btn btn-primary min-h-11">Add New Guide</a></div>;
}
