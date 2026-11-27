import React, { useEffect, useState } from 'react';
import { getInitials } from '../engine/lineageGraph';
import { getMediaObjectUrl } from '../storage/archiveDb';
import type { Person } from '../types/lineage';
import { ProtectedPortraitCanvas } from './ProtectedPortraitCanvas';

interface PortraitThumbProps {
  person: Person;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

export const PortraitThumb: React.FC<PortraitThumbProps> = ({
  person,
  className = '',
  size = 'md',
}) => {
  const [resolvedMedia, setResolvedMedia] = useState<{
    assetId: string;
    url: string;
  } | null>(null);
  const assetId = person.photo?.assetId;

  useEffect(() => {
    let active = true;
    if (!assetId) return;
    void getMediaObjectUrl(assetId).then((resolved) => {
      if (active && resolved) {
        setResolvedMedia({ assetId, url: resolved });
      }
    });
    return () => {
      active = false;
    };
  }, [assetId]);

  const url = assetId && resolvedMedia?.assetId === assetId ? resolvedMedia.url : undefined;
  const framing = person.photo?.framing;

  return (
    <div
      className={`portrait-thumb portrait-thumb--${size} ${className}`}
      onContextMenu={(e) => e.preventDefault()}
    >
      {url ? (
        <ProtectedPortraitCanvas
          src={url}
          alt={person.name}
          className="portrait-thumb__img"
          framing={framing}
          fit="cover"
        />
      ) : (
        <div className="portrait-thumb__monogram" aria-hidden="true">
          <span>{getInitials(person)}</span>
        </div>
      )}
    </div>
  );
};
