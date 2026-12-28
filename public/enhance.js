/* NHW enhancement: 3D doctor + floating shapes injected into ORIGINAL page */
(function(){
var hero=document.querySelector('.hero-reference');
if(hero){[['90px','6%','12%','rgba(11,179,192,.35)'],['54px','46%','78%','rgba(242,181,68,.4)'],['130px','88%','64%','rgba(8,127,140,.22)']].forEach(function(a,i){var o=document.createElement('span');o.className='nhw-orb';o.style.cssText='width:'+a[0]+';height:'+a[0]+';right:'+a[1]+';top:'+a[2]+';background:radial-gradient(circle at 32% 30%,#fff,'+a[3]+');animation-delay:'+(i*1.6)+'s';hero.appendChild(o)})}
window.nhwSpeak=function(){if(window.nhwStartTour)window.nhwStartTour()};window.nhwStop=function(){};
})();
