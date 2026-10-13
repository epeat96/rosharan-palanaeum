import { useState, useEffect } from 'react';
import { warControlsUrl } from '../lib/war-controls-state';

export default function GuideControls() {
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    // 1. Instantly read from cache to prevent flicker
    const cached = localStorage.getItem('rosharan_can_edit_guides');
    if (cached === 'true') {
      setCanEdit(true);
    }

    const checkPermissions = async () => {
      const apiKey = localStorage.getItem('rosharan_torn_api_key');
      if (!apiKey) return;

      try {
        const res = await fetch(warControlsUrl(import.meta.env.BASE_URL, '/api/users/me'), {
          headers: { 'X-Torn-ApiKey': apiKey }
        });
        if (res.ok) {
          const data = await res.json();
          setCanEdit(data.can_edit_guides);
          
          // 2. Save the fresh result to cache for next time
          if (data.can_edit_guides) {
            localStorage.setItem('rosharan_can_edit_guides', 'true');
          } else {
            localStorage.removeItem('rosharan_can_edit_guides');
          }
        }
      } catch (err) {
        console.error(err);
      }
    };
    
    checkPermissions();
  }, []);

  if (!canEdit) return null;

  return (
    <div className="flex justify-center mb-8">
      <a 
        href={warControlsUrl(import.meta.env.BASE_URL, '/guides/new')}
        className="btn btn-primary px-6 font-bold text-sm flex items-center gap-2 font-['Cinzel',serif] tracking-wider uppercase"
      >
        <span>+</span> Add New Guide
      </a>
    </div>
  );
}
