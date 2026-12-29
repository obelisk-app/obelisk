'use client';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useVideoCarousel } from '@/hooks/marketing/useVideoCarousel';
import { landingMedia } from '@/utils/marketing/landing-media';
import { ChevronLeftIcon, ChevronRightIcon, PlayIcon } from '@/assets/icons';
import Button from '@/components/ui/buttons/Button';
import IconButton from '@/components/ui/buttons/IconButton';
import { LANDING_VIDEOS } from '@/constants/marketing/videos';
import GuideChat from './GuideChat';

export default function VideoCarousel() {
  const t = useTranslations();
  const locale = useLocale();
  const { index, videoRef, select, started, play, previous, next, onTouchStart, onTouchEnd } = useVideoCarousel();
  const current = LANDING_VIDEOS[index];
  const title = t(`marketing.landing.video.${current}`);
  const source = landingMedia(`/landing/${current}.mp4`, locale);
  return (
    <div>
      <div className={`relative overflow-hidden rounded-2xl border border-white/15 bg-black ${current === 'pocket' ? 'aspect-[9/16] max-h-[65svh] mx-auto sm:aspect-[8/5] sm:max-h-none sm:bg-radial sm:from-lime-900/50 sm:to-black' : 'aspect-[8/5]'}`}>
        <video ref={videoRef} key={source} src={source} playsInline controls={started} preload="none"
          poster={source.replace('.mp4', '.webp')} aria-label={title} className="absolute inset-0 h-full w-full object-contain" />
        {!started && (
          <Button variant="bare" className="absolute inset-0 grid w-full cursor-pointer touch-pan-y place-items-center bg-black/20 hover:bg-black/10"
            aria-label={`${t('marketing.landing.video.play')}: ${title}`} onClick={play} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <span className="grid size-14 place-items-center rounded-full bg-lc-green text-lc-black shadow-xl sm:size-20"><PlayIcon size={28} /></span>
          </Button>
        )}
      </div>
      <div className="demo-pager my-4 flex items-center justify-between gap-3">
        <IconButton aria-label={t('common.previous')} disabled={index === 0} onClick={previous}><ChevronLeftIcon size={24} /></IconButton>
        <div aria-live="polite" className="text-center font-semibold text-lc-white sm:text-lg">
          <span className="block font-mono text-xs text-lc-green">0{index + 1} / 0{LANDING_VIDEOS.length}</span>{title}
        </div>
        <IconButton aria-label={t('common.next')} disabled={index === LANDING_VIDEOS.length - 1} onClick={next}><ChevronRightIcon size={24} /></IconButton>
      </div>
      <div className="grid touch-pan-y grid-cols-3 gap-2 sm:gap-4" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {LANDING_VIDEOS.map((id, i) => (
          <Button key={id} variant="bare" aria-pressed={i === index} aria-label={t(`marketing.landing.video.${id}`)} onClick={() => select(i)}
            className="relative aspect-video cursor-pointer overflow-hidden rounded-xl border-2 border-transparent opacity-65 hover:opacity-100 aria-pressed:border-lc-green aria-pressed:opacity-100">
            <Image fill alt="" sizes="(max-width: 900px) 30vw, 280px" src={landingMedia(`/landing/${id}.webp`, locale)} className="object-cover" />
            <span className="absolute inset-x-0 bottom-0 hidden bg-gradient-to-t from-black via-black/80 to-transparent px-3 pt-8 pb-2 text-left text-sm font-semibold text-white sm:block">{t(`marketing.landing.video.${id}`)}</span>
          </Button>
        ))}
      </div>
      <GuideChat key={current} video={current} />
    </div>
  );
}
