import 'react';

declare module 'react' {
  interface HTMLAttributes<T> {
    interestfor?: string;
    popover?: '' | 'auto' | 'manual' | 'hint';
  }

  interface DialogHTMLAttributes<T> {
    closedby?: 'any' | 'closerequest' | 'none';
  }
}
