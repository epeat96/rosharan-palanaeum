import { useState, useEffect } from 'react';

export default function GuideControls() {
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    const checkPermissions = async () => {
      const apiKey = localStorage.getItem('rosharan_torn_api_key');
      if (!apiKey) return;

      try {
        const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;
        const res = await fetch(`${base}/api/users/me`, {
          headers: { 'X-Torn-ApiKey': apiKey }
        });
        if (res.ok) {
          const data = await res.json();
          setCanEdit(data.can_edit_guides);
        }
      } catch (err) {
        console.error(err);
      }
    };
    
    checkPermissions();
  }, []);

  if (!canEdit) return null;

  const base = import.meta.env.BASE_URL === '/' ? '' : import.meta.env.BASE_URL;

  return (
    <div className="flex justify-center mb-8 animate-fade-in-up">
      <a 
        href={`${base}/guides/new`} 
        className="btn-gold px-6 py-2 rounded font-bold text-sm flex items-center gap-2"
        style={{ fontFamily: "'Cinzel', serif" }}
      >
        <span>+</span> Add New Guide
      </a>
    </div>
  );
}
