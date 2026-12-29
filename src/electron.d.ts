import type { WtApi } from '../electron/preload.ts';

declare global {
  interface Window {
    wtApi: WtApi;
  }

  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & {
          src?: string;
          partition?: string;
          allowpopups?: boolean | string;
          useragent?: string;
        },
        HTMLElement
      >;
    }
  }
}

export {};
