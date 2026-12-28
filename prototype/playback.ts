export const playbackRates=[0.5,1,1.5,2];
export const initialPlayback={rate:1,volume:100,muted:false};
export type Playback=typeof initialPlayback;

// A zero slider mutes without forgetting the previous listening level.
export function volumeAt(settings:Playback,level:number):Playback{
  const volume=Math.max(0,Math.min(100,Math.round(level)));
  return {...settings,muted:volume===0,volume:volume||settings.volume};
}

type MediaControls=Pick<HTMLMediaElement,'volume'|'muted'|'playbackRate'|'defaultPlaybackRate'>;
export function applyPlayback(media:MediaControls,settings:Playback,audible:boolean){
  media.muted=settings.muted||!audible;
  media.volume=settings.volume/100;
  // Changing the source may reset the active rate to the element default.
  if(media.defaultPlaybackRate!==settings.rate)media.defaultPlaybackRate=settings.rate;
  if(media.playbackRate!==settings.rate)media.playbackRate=settings.rate;
}
