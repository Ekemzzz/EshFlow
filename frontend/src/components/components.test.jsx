import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';
import { PasswordInput } from './PasswordInput';

describe('Button', () => {
  it('locks itself and swaps the label while an action is in flight', () => {
    render(
      <Button loading onClick={vi.fn()}>
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Please wait…' });
    expect(button).toBeDisabled();
  });

  it('fires its handler and keeps its label when idle', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);
    screen.getByRole('button', { name: 'Save' }).click();
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('Alert', () => {
  it('announces itself politely to assistive tech', () => {
    render(<Alert tone="success">Task completed.</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('Task completed.');
  });
});

describe('Modal', () => {
  it('exposes a labelled dialog and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <Modal title="New task" onClose={onClose}>
        <div>form body</div>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('form body')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('dismisses from the backdrop but not from clicks inside the panel', () => {
    const onClose = vi.fn();
    render(
      <Modal title="Details" onClose={onClose}>
        <div>inner</div>
      </Modal>,
    );
    screen.getByText('inner').click();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('dialog').parentElement);
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('PasswordInput', () => {
  it('switches the input type and its own label when toggled', () => {
    render(<PasswordInput id="password" defaultValue="secret" />);
    const input = document.getElementById('password');
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('keeps the toggle button out of form submission', () => {
    const onSubmit = vi.fn();
    render(
      <form onSubmit={onSubmit}>
        <PasswordInput id="password" defaultValue="secret" />
        <button type="submit">Save</button>
      </form>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.getElementById('password')).toHaveAttribute('type', 'text');
  });
});
