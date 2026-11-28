/*
 * Pie oficial de EDUmind, portado a Preact desde @edumind/footer v1.2.1 (EDUmindFooter.tsx).
 * Misma estructura, clases, textos y enlaces que el componente oficial, en su variante compacta.
 * No se usa el paquete tal cual porque es de React y Forxa es de Preact.
 *
 * Copyright (C) 2024-2026 Luis Vilela Acuña <contacto@edumind.es>
 * SPDX-License-Identifier: AGPL-3.0-or-later OR EUPL-1.2
 *
 * EDUmind® es una marca registrada en España (OEPM), titularidad de Luis Vilela Acuña.
 */
import { useState } from 'preact/hooks';
import { lang } from '../i18n';
import './footer.css';

export const REPO_URL = 'https://github.com/edumind-es/forxa';
const APP_NAME = 'Forxa';
const AUTHOR = 'Luis Vilela Acuña';
const STAGE = 'Beta';

const translations = {
  es: {
    copyright: '© {year} EDUmind® por',
    feedback: 'Reportar incidencia',
    updateApp: 'Actualizar app',
    updatingApp: 'Actualizando...',
    legal: 'Legal y privacidad',
    appId: 'App',
    technicalVersion: 'Versión técnica',
    privacy: 'Privacidad',
    legalNotice: 'Aviso legal',
    cookies: 'Cookies',
    aiPolicy: 'IA y desarrollo',
    support: '💚 Apoyar',
    openSource: 'Software libre con licencia',
    sourceCode: 'Código fuente en GitHub',
  },
  gl: {
    copyright: '© {year} EDUmind® por',
    feedback: 'Reportar incidencia',
    updateApp: 'Actualizar app',
    updatingApp: 'Actualizando...',
    legal: 'Legal e privacidade',
    appId: 'App',
    technicalVersion: 'Versión técnica',
    privacy: 'Privacidade',
    legalNotice: 'Aviso legal',
    cookies: 'Cookies',
    aiPolicy: 'IA e desenvolvemento',
    support: '💚 Apoiar',
    openSource: 'Software libre con licenza',
    sourceCode: 'Código fonte en GitHub',
  },
};

const out = { target: '_blank', rel: 'noopener noreferrer' } as const;

export function Footer() {
  const t = translations[lang.value];
  const [updating, setUpdating] = useState(false);
  const version = __APP_VERSION__;
  const technical = `v${version} (${STAGE})`;
  const canUpdate = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

  // «Actualizar app»: pide al navegador la versión nueva, la activa y recarga.
  const update = async (e: Event) => {
    e.preventDefault();
    if (updating) return;
    setUpdating(true);
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(async (reg) => {
        try { await reg.update(); } catch { /* sin red: se recarga igual */ }
        reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
      }));
    } finally {
      const url = new URL(window.location.href);
      url.searchParams.set('app_update', String(Date.now()));
      window.location.replace(url.toString());
    }
  };

  return (
    <footer class="edumind-footer edumind-footer--compact" aria-label={`Footer ${APP_NAME}`}>
      <div class="edumind-footer__main">
        <div class="edumind-footer__info">
          <p class="edumind-footer__app-name"><strong>{APP_NAME}</strong></p>
          <p class="edumind-footer__copyright">{t.copyright.replace('{year}', String(new Date().getFullYear()))} <strong>{AUTHOR}</strong></p>
          <p class="edumind-footer__license">
            {t.openSource}{' '}
            <a href="https://www.gnu.org/licenses/agpl-3.0.html" {...out}>AGPL-3.0-or-later</a>
            {' / '}
            <a href="https://eupl.eu/1.2/es/" {...out}>EUPL-1.2</a>
            <span aria-hidden="true"> · </span>
            <a href={REPO_URL} {...out}>{t.sourceCode}</a>
          </p>
        </div>
        <div class="edumind-footer__links">
          <div class="edumind-footer__legal-links" aria-label={t.legal}>
            <a href="https://edumind.es/es/legal/privacidad" {...out}>{t.privacy}</a>
            <span aria-hidden="true">·</span>
            <a href="https://edumind.es/es/legal" {...out}>{t.legalNotice}</a>
            <span aria-hidden="true">·</span>
            <a href="https://edumind.es/es/legal/cookies" {...out}>{t.cookies}</a>
            <span aria-hidden="true">·</span>
            <a href="https://edumind.es/es/legal/ia" {...out}>{t.aiPolicy}</a>
            <span aria-hidden="true">·</span>
            <a href="https://donar.edumind.es" {...out} class="edumind-footer__support-link">{t.support}</a>
          </div>
        </div>
      </div>
      <div class="edumind-footer__meta">
        <span class="edumind-footer__version-badge" title={`${t.technicalVersion}: ${technical}`}>v{version} · {STAGE}</span>
        {canUpdate && (
          <a href="#actualizar-app" class="edumind-footer__action-link" aria-label={updating ? t.updatingApp : t.updateApp} onClick={update}>
            {updating ? t.updatingApp : t.updateApp}
          </a>
        )}
        <a href={`${REPO_URL}/issues/new/choose`} class="edumind-footer__action-link" {...out}>{t.feedback}</a>
      </div>
    </footer>
  );
}
