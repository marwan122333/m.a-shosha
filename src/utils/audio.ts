const receiveSound = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
receiveSound.volume = 0.5;

const sendSound = new Audio('https://assets.mixkit.co/active_storage/sfx/2571/2571-preview.mp3');
sendSound.volume = 0.5;

export const playReceiveSound = () => {
  receiveSound.currentTime = 0;
  receiveSound.play().catch(e => console.log('Audio play failed:', e));
};

export const playSendSound = () => {
  sendSound.currentTime = 0;
  sendSound.play().catch(e => console.log('Audio play failed:', e));
};
