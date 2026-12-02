/** @jest-environment jsdom */
import {createEpisodeSlide} from '../episode-slide';
function mount() {
  const stage=document.createElement('div'), card=document.createElement('div');
  card.innerHTML='<canvas hidden></canvas><span></span>'; card.hidden=true;
  Object.defineProperty(stage,'offsetHeight',{value:640});
  const target={url:'/test.m3u8',label:'Episode 2'};
  const lookup=jest.fn(step=>step===1?target:null);
  return {stage,card,motion:createEpisodeSlide(stage,card,lookup),lookup};
}
beforeEach(()=>{jest.useFakeTimers();window.matchMedia=()=>({matches:false});});
afterEach(()=>jest.useRealTimers());
test('picture follows drag; adjacent episode lands before selection; old-source ready cannot dismiss preview',()=>{
  const {stage,card,motion}=mount(), next=jest.fn();motion.move(-140);
  expect(stage.style.transform).toContain('-140px');expect(card.style.transform).toContain('500px');
  expect(card.hidden).toBe(false);expect(card.textContent).toBe('Episode 2');
  motion.finish(1,next);expect(next).not.toHaveBeenCalled();jest.advanceTimersByTime(191);
  expect(next.mock.calls).toEqual([[1]]);expect(card.hidden).toBe(false);
  motion.ready('/original');expect(card.hidden).toBe(false);
  motion.ready('/test.m3u8');expect(card.hidden).toBe(true);expect(stage.style.transform).toBe('');
});
test('boundary resists; canceled drag, reversal and interrupted landing do not select',()=>{
  const {stage,card,motion}=mount(), next=jest.fn();
  motion.move(-91);motion.move(100);expect(card.hidden).toBe(true);expect(stage.style.transform).toContain('22px');
  motion.finish(-1,next);jest.runAllTimers();motion.move(-30);motion.finish(null,next);jest.runAllTimers();
  motion.move(-100);motion.finish(1,next);motion.cancelGesture();jest.runAllTimers();
  expect(next).not.toHaveBeenCalled();expect(card.hidden).toBe(true);expect(stage.style.transform).toBe('');
});
test('reduced motion switches immediately with no translated surface or preview',()=>{
  window.matchMedia=()=>({matches:true});const {stage,card,motion}=mount(), next=jest.fn();
  motion.move(-130);expect(stage.style.transform).toBe('');expect(card.hidden).toBe(true);
  motion.finish(1,next);expect(next).toHaveBeenCalledWith(1);
  motion.move(140);motion.finish(-1,next);expect(next).toHaveBeenCalledTimes(1);
});
test('selection never commits a replaced target and preview clears on timeout',()=>{
  const {card,motion,lookup}=mount(), next=jest.fn();motion.move(-160);motion.finish(1,next);
  lookup.mockReturnValueOnce({url:'/other',label:'x'});jest.runAllTimers();expect(next).not.toHaveBeenCalled();
  motion.move(-100);motion.finish(1,next);jest.runAllTimers();expect(card.hidden).toBe(true);expect(next).toHaveBeenCalledTimes(1);
});
