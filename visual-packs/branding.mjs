/** Display-only QA identity; original QA prototype is not changed by default.
 *
 * This is NOT a separate commercial game license. Card text, S6 names/IDs,
 * original printed source images outside the visual map remain blocked.
 */
import {QA_PACK_ID} from './selector.mjs';
import {QA_CONTENT_PROFILE} from "../content-packs/registry.mjs";
export const GEOMETRIC_IDENTITY=Object.freeze({
  title:QA_CONTENT_PROFILE.title,
  short:QA_CONTENT_PROFILE.brand,
  subtitle:QA_CONTENT_PROFILE.subtitle,
  tagline:QA_CONTENT_PROFILE.intro.vi,
  hudRegion:"CENTER / TEST ARENA",
  disclosure:"HÌNH HỌC QA · NỘI DUNG GAME VẪN CẦN GIẤY PHÉP",
});
const previous=new WeakMap();
function swap(el,value,restore){
  if(!el)return;
  if(!previous.has(el))previous.set(el,el.innerHTML);
  if(restore)el.innerHTML=previous.get(el);
  else el.textContent=value;
}
let originalTitle=null;
export function applyVisualIdentity(doc,pack,{context='landing'}={}){
  if(!doc||!['landing','table'].includes(context))return;
  const qa=pack===QA_PACK_ID;
  if(originalTitle===null)originalTitle=doc.title;
  doc.title=qa?GEOMETRIC_IDENTITY.title:originalTitle;
  if(context==='landing'){
    swap(doc.querySelector('.topbar .brand strong'),GEOMETRIC_IDENTITY.short,!qa);
    swap(doc.querySelector('.topbar .brand small'),GEOMETRIC_IDENTITY.subtitle,!qa);
    swap(doc.querySelector('.topbar .brand-mark'),'◇',!qa);
    swap(doc.querySelector('.hero-copy .eyebrow'),QA_CONTENT_PROFILE.eyebrow,!qa);
    swap(doc.querySelector('#hero-title'),QA_CONTENT_PROFILE.hero.vi,!qa);
    swap(doc.querySelector('.hero-copy .intro'),QA_CONTENT_PROFILE.intro.vi,!qa);
    const brand=doc.querySelector('.topbar .brand');
    if(brand)brand.setAttribute('aria-label',qa?GEOMETRIC_IDENTITY.title:'King of Tokyo: Godzilla · bản fan-made');
    doc.body.dataset.visualIdentity=qa?QA_PACK_ID:'original';
    const meta=doc.querySelector('meta[name="description"]');
    if(meta&&qa)meta.setAttribute("content",QA_CONTENT_PROFILE.documentDescription.vi);
  }else if(qa){
    swap(doc.querySelector('.top .brand-copy strong'),GEOMETRIC_IDENTITY.short,false);
    swap(doc.querySelector('.top .brand-copy small'),GEOMETRIC_IDENTITY.subtitle,false);
    swap(doc.querySelector('.top .brand .mark'),'◇',false);
    swap(doc.querySelector('.top .location'),GEOMETRIC_IDENTITY.hudRegion,false);
    const brand=doc.querySelector('.top .brand');
    if(brand)brand.setAttribute('aria-label',GEOMETRIC_IDENTITY.title);
    const bookButton=doc.querySelector('#openRulebookButton');
    if(bookButton){
      bookButton.setAttribute('aria-label','Xem trang minh họa hình học QA bằng camera 3D, không phải sách luật gốc');
      const copy=bookButton.querySelector('.tool-label');
      if(copy)copy.textContent='Sổ QA';
    }
    const readButton=doc.querySelector('#readRulesOnTable');
    if(readButton)readButton.textContent='XEM SÁCH HÌNH HỌC 3D · H';
    const warning=doc.querySelector("#settingsMatchPanel .s7-hint");
    if(warning&&!warning.dataset.qaContentDisclosure){
      const note=doc.createElement("p");
      note.className="s7-hint qa-content-rights-note";
      note.dataset.qaContentDisclosure="true";
      note.textContent="BẢN QA NỘI BỘ · Ảnh đã thay bằng hình học; nội dung thẻ, tên và luật S6 chưa được cấp phép để phát hành.";
      warning.after(note);
    }
    const fallback=doc.querySelector('#fallback');
    const originalPdf=fallback?.querySelector('a[href$=".pdf"]');
    if(originalPdf){
      originalPdf.href='../../../visual-packs/geometric-qa/guide.html';
      originalPdf.textContent='Đọc hướng dẫn thao tác hình học (không phải luật gốc)';
    }
  }
}
