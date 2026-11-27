import React, { useEffect, useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { api, fetchPrivateBlob } from '../lib/api';

interface AuthImageProps {
  photoId: string;
  alt: string;
  className?: string;
  refreshKey?: string | number;
}

export const AuthImage: React.FC<AuthImageProps> = ({
  photoId,
  alt,
  className = 'w-full h-full object-cover',
  refreshKey = '',
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setError(false);

    fetchPrivateBlob(api.photos.contentUrl(photoId))
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [photoId, refreshKey]);

  if (error) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 p-3 text-center">
        <ImageIcon className="w-6 h-6 mb-1" />
        <span className="text-xs truncate max-w-full">{alt || 'Imagem indisponível'}</span>
      </div>
    );
  }

  if (!objectUrl) {
    return <div className="w-full h-full bg-slate-100 animate-pulse" />;
  }

  return (
    <img
      src={objectUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
};
