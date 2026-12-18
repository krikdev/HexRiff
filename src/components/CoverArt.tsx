import React, {useState} from 'react';

interface CoverArtProps {
  src: string | null;
  alt: string;
  sizeClass?: string;
  roundedClass?: string;
  spinning?: boolean;
}

export const CoverArt: React.FC<CoverArtProps> = ({
  src,
  alt,
  sizeClass = 'w-11 h-11',
  roundedClass = 'rounded-lg',
  spinning = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} overflow-hidden bg-[#171A22] border border-black/10 dark:border-white/10 shrink-0`}
      >
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-[#181B24] dark:bg-[#181B24] border border-black/10 dark:border-white/10 flex items-center justify-center shrink-0 overflow-hidden`}
      aria-label={alt}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={`w-[74%] h-[74%] ${spinning ? 'animate-[spin_14s_linear_infinite]' : ''}`}
      >
        <circle cx="32" cy="32" r="26" stroke="#2D3242" strokeWidth="2" fill="#0F1117" />
        <circle cx="32" cy="32" r="20" stroke="#242936" strokeWidth="1.1" />
        <polygon
          points="32,17 45,24.5 45,39.5 32,47 19,39.5 19,24.5"
          stroke="#4A5368"
          strokeWidth="2"
          fill="#141822"
        />
        <polygon
          points="34.5,22 27,33 31.5,33 29.5,42 37,31 32.5,31"
          fill="var(--accent)"
        />
      </svg>
    </div>
  );
};
