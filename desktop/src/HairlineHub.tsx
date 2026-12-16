import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import { useEffect, useRef } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { Text } from '@astryxdesign/core/Text';

type Figure = {
  mount: (host: { stage: HTMLElement; svg: SVGElement; read: { textContent: string | null } }, value: number) => { set: (value: number) => void; destroy: () => void };
  range: number[];
};
type Engine = {
  inject: (root: Document) => void;
  setReducedMotion: (on: boolean) => void;
  mk: (tag: string, attrs: Record<string, string>, parent: HTMLElement) => SVGElement;
};
declare global {
  interface Window { HL?: Engine; noteptionHairlineHub?: Figure }
}

/** A pointer study, not a status display or an editable connection graph. */
export default function HairlineHub({ className = '' }: { className?: string }) {
 useLocale();
  const stageRef = useRef<HTMLDivElement>(null);
  const readRef = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const stage = stageRef.current, read = readRef.current;
    const engine = window.HL, figure = window.noteptionHairlineHub;
    if (!stage || !read || !engine || !figure) return;
    engine.inject(document);
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    engine.setReducedMotion(preference.matches);
    const svg = engine.mk('svg', { viewBox: '0 0 400 320', 'aria-hidden': 'true' }, stage);
    const output = {
      get textContent() { return read.textContent; },
      set textContent(value: string | null) { read.textContent = value === 'rest' ? t("연결 허브") : value; },
    };
    const handle = figure.mount({ stage, svg, read: output }, figure.range[1]);
    const updateMotion = () => {
      engine.setReducedMotion(preference.matches);
      handle.set(figure.range[1]);
    };
    preference.addEventListener('change', updateMotion);
    return () => {
      preference.removeEventListener('change', updateMotion);
      handle.destroy();
      svg.remove();
    };
  }, []);
  return <VStack as="figure" gap={1} className={`hairline-hub ${className}`}>
    <VStack ref={stageRef} className="hairline-hub-stage" data-hairline="noteption-hub" role="img" aria-label={t("문서 묶음과 연결선이 마우스 방향에 반응하는 연결 허브 일러스트레이션")} />
    <Text type="supporting" color="secondary"><output ref={readRef}>{t("연결 허브")}</output></Text>
  </VStack>;
}
