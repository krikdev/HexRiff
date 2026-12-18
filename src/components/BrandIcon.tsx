import React, {useState} from 'react';

interface BrandIconProps {
  className?: string;
  roundedClass?: string;
  alt?: string;
}

/**
 * HexRiff brand mark: forged brushed-steel industrial hexagon + code brackets < >
 * + molten high-gain heavy-metal riff lightning slash.
 */
export const BrandIcon: React.FC<BrandIconProps> = ({
  className = 'w-7 h-7',
  roundedClass = 'rounded-lg',
  alt = 'HexRiff',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden bg-[#0B0C0F] ring-1 ring-black/15 dark:ring-white/15 shrink-0 ${roundedClass} ${className}`}
    >
      {!imgFailed ? (
        <img
          src={`${import.meta.env.BASE_URL}hexriff-icon.png`}
          alt={alt}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover select-none"
          draggable={false}
        />
      ) : (
        <svg viewBox="0 0 512 512" fill="none" className="w-full h-full" aria-hidden="true">
          <rect width="512" height="512" fill="#0B0C0F" />
          <polygon
            points="256,52 432.7,154 432.7,358 256,460 79.3,358 79.3,154"
            fill="#4B556B"
          />
          <polygon
            points="256,88 401.5,172 401.5,340 256,424 110.5,340 110.5,172"
            fill="#0D1016"
          />
          <polygon points="124,256 196,178 228,178 162,256 228,334 196,334" fill="#E2E8F0" />
          <polygon points="388,256 316,178 284,178 350,256 284,334 316,334" fill="#E2E8F0" />
          <polygon points="284,124 204,262 254,262 228,388 308,250 258,250" fill="var(--accent)" />
        </svg>
      )}
    </span>
  );
};
