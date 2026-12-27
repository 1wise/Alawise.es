import { useState } from 'react';

interface ForestBannerProps {
  compact?: boolean;
}

const BANNER_IMAGE_SRC = '/src/assets/images/alawise_forest_banner_1797132230672.jpg';

export function ForestBanner({ compact = false }: ForestBannerProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section
      aria-label="Cabecera editorial Alawise"
      className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-5"
    >
      <div
        className={`relative w-full overflow-hidden rounded-lg border border-[#DDD6C8] dark:border-[#272B27] bg-[#1F2C20] ${
          compact ? 'h-28 sm:h-36' : 'h-48 sm:h-60 lg:h-68'
        }`}
      >
        {!imgFailed ? (
          <img
            src={BANNER_IMAGE_SRC}
            alt="Bosque otoñal iluminado por el sol con suelo de musgo, imagen emblemática de Alawise.es"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center scale-105"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#233626] via-[#3A4D2F] to-[#5E4725]" />
        )}

        <div
          className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/20"
          aria-hidden="true"
        />

        <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8">
          <p className="text-xs sm:text-sm font-medium tracking-wide text-[#EFE9DC]/90 mb-1">
            Biblioteca de textos clásicos
          </p>
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-1.5 sm:gap-4">
            <h1
              className={`font-display font-semibold text-[#FAF8F4] tracking-tight leading-tight ${
                compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-4xl'
              }`}
            >
              Alawise: Otra forma de decir cautela
            </h1>
          </div>
        </div>
      </div>
    </section>
  );
}
