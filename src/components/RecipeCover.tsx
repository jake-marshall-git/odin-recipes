import { useEffect, useState } from 'react';
import { Utensils } from 'lucide-react';

interface RecipeCoverProps {
  title: string;
  category: string;
  imageUrl?: string;
  aspectClass?: string;
}

export function RecipeCover({
  title,
  category,
  imageUrl,
  aspectClass = 'aspect-[4/3]',
}: RecipeCoverProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  if (imageUrl && !imgError) {
    return (
      <div className={`w-full overflow-hidden bg-zinc-100 ${aspectClass}`}>
        <img
          src={imageUrl}
          alt={title}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex w-full flex-col justify-between bg-zinc-100 p-5 text-zinc-900 ${aspectClass}`}
    >
      <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
        <span>{category || 'Recipe'}</span>
        <Utensils className="h-4 w-4 text-zinc-400" aria-hidden="true" />
      </div>
      <p className="font-serif text-xl font-semibold leading-snug text-zinc-800 line-clamp-3">
        {title}
      </p>
    </div>
  );
}
