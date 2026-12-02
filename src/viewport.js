// Convert a client-space pointer to the actual canvas's normalized device coordinates.
// The canvas may be narrower or shorter than the browser because of the control dock.
export function clientToNdc(clientX,clientY,rect){
  if(rect.width<=0||rect.height<=0)return {x:0,y:0};
  return {x:(clientX-rect.left)/rect.width*2-1,y:1-(clientY-rect.top)/rect.height*2};
}
