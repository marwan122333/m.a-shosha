import React, { useRef, useState, useEffect } from 'react';

interface PinInputProps {
  length?: number;
  value: string;
  onChange: (val: string) => void;
  onSubmit?: () => void;
}

export default function PinInput({ length = 15, value, onChange, onSubmit }: PinInputProps) {
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);

  // Ensure value is padded/trimmed to length
  const paddedValue = (value || '').padEnd(length, ' ').slice(0, length);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    let char = e.target.value;
    
    // If the user pastes a full string or link
    if (char.length > 1) {
      // Extract all digits from the pasted string
      const digits = char.replace(/\D/g, '');
      if (digits.length > 0) {
        const newVal = digits.slice(0, length);
        onChange(newVal);
        // Focus the appropriate input
        const focusIndex = Math.min(newVal.length, length - 1);
        inputsRef.current[focusIndex]?.focus();
      }
      return;
    }

    // Keep only digits
    if (char && !/^\d$/.test(char)) return;

    const valArr = paddedValue.split('');
    valArr[index] = char || ' ';
    const newVal = valArr.join('').trimEnd();
    onChange(newVal);

    if (char && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    } else if (char && index === length - 1) {
      // Reached the end
      if (onSubmit) onSubmit();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Backspace') {
      if (paddedValue[index] === ' ' && index > 0) {
        // Move back and clear previous
        const valArr = paddedValue.split('');
        valArr[index - 1] = ' ';
        onChange(valArr.join('').trimEnd());
        inputsRef.current[index - 1]?.focus();
      } else {
        // Clear current
        const valArr = paddedValue.split('');
        valArr[index] = ' ';
        onChange(valArr.join('').trimEnd());
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    } else if (e.key === 'Enter') {
      if (onSubmit) onSubmit();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text/plain');
    const digits = pastedData.replace(/\D/g, '');
    if (digits) {
      const newVal = digits.slice(0, length);
      onChange(newVal);
      const focusIndex = Math.min(newVal.length, length - 1);
      inputsRef.current[focusIndex]?.focus();
    }
  };

  return (
    <div className="flex gap-1 justify-center flex-wrap" dir="ltr">
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => (inputsRef.current[i] = el)}
          type="text"
          inputMode="numeric"
          maxLength={15} // allow paste
          className="w-6 h-8 sm:w-8 sm:h-10 text-center font-mono text-sm sm:text-base font-bold bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none transition-all"
          value={paddedValue[i] !== ' ' ? paddedValue[i] : ''}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          onPaste={handlePaste}
        />
      ))}
    </div>
  );
}
