/** Bench indicator model only: no actuation or hardware interface. */
export function displayCue({sector, which, current, station, payoutMm, luff, stopReady, overloadReady, ropeReady, travelReady, slewRequested, hoistRequested}){
 const valid = current === true && station === "NE" && payoutMm === 1200 && Array.isArray(sector)&&sector.length===2
   && sector.every(Number.isFinite)&&sector[0]>=0&&sector[1]<=90&&sector[0]<=sector[1];
 const high=valid && which==="high" && luff>=40 && luff<=60;
 const low=valid && which==="low" && luff===15 && (sector[1]<40 || sector[0]>48);
 const enabled=(high||low)&&[stopReady,overloadReady,ropeReady,travelReady].every(x=>x===true);
 return {slewIndicator:enabled&&slewRequested===true,hoistIndicator:enabled&&hoistRequested===true};
}
