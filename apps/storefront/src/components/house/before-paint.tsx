'use client';

/** Said before anything is drawn, so a page is laid out for the room from its first moment; the stage takes it back where there can be none (src/house/stage.tsx). */
const WAITING = "try{if(!/[?&]house=still(&|$)/.test(location.search)&&!(navigator.connection&&navigator.connection.saveData))document.documentElement.dataset.house='waiting'}catch(e){}";

/** It runs while the browser reads the page. Only the server writes it as a script: when React draws it again (a page that is not found), it is plain text. */
export function BeforePaint() {
  return <script type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: WAITING }} />;
}
