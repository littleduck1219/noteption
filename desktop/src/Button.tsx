import { t, message as uiMessage } from './i18n.mjs';
import { useLocale } from './Locale';
import React,{useId} from 'react';

/** Prevent native click/submit activation before any consumer handler runs. */
export function guardActivation<E extends React.SyntheticEvent>(disabled:boolean,event:E,handler?:React.EventHandler<E>){
 if(!disabled){handler?.(event);return;}
 if(!('key' in event)||event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();}
}

/** Keep the same focusable button while availability changes. */
export default function Button({disabled,children,title,className,onClick,onClickCapture,onKeyDown,onKeyDownCapture,onKeyUp,onKeyUpCapture,...props}:React.ButtonHTMLAttributes<HTMLButtonElement>){
 const id=useId();
 const unavailable=!!disabled||props['aria-disabled']===true||props['aria-disabled']==='true';
 const description=[props['aria-describedby'],unavailable?id:undefined].filter(Boolean).join(' ')||undefined;
 return <button {...props} className={[className,unavailable&&'disabled-control'].filter(Boolean).join(' ')} aria-disabled={unavailable||undefined} aria-describedby={description} title={unavailable?undefined:title}
  onClick={event=>guardActivation(unavailable,event,onClick)} onClickCapture={event=>guardActivation(unavailable,event,onClickCapture)}
  onKeyDown={event=>guardActivation(unavailable,event,onKeyDown)} onKeyDownCapture={event=>guardActivation(unavailable,event,onKeyDownCapture)}
  onKeyUp={event=>guardActivation(unavailable,event,onKeyUp)} onKeyUpCapture={event=>guardActivation(unavailable,event,onKeyUpCapture)}>
  {children}{unavailable&&<span id={id} className="disabled-reason" role="tooltip" aria-hidden="true">{title||t("현재 작업이 끝난 뒤 사용할 수 있습니다.")}</span>}
 </button>;
}
