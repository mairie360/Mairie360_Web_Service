import { afterEach, describe, it, expect, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DataState } from '@mairie360/lib-components/primitives';
import { MessageThread } from './MessageThread';

const threadProps = { emptyStateLabel: 'Choisissez un fil', mentionOptions: [], businessReferenceOptions: [] };

describe('MessageThread', () => {
  it('distinguishes no conversation, an empty one and its messages, and forwards its ref', () => {
    const ref = React.createRef<HTMLDivElement>();
    const { rerender } = render(<MessageThread ref={ref} hasConversation={false} messages={[]} {...threadProps} />);
    expect(screen.getByText('Choisissez un fil')).toBeVisible();
    rerender(<MessageThread ref={ref} hasConversation messages={[]} {...threadProps} />);
    expect(screen.getByText('Aucun message pour l’instant')).toBeVisible();
    rerender(<MessageThread ref={ref} hasConversation messages={[{ id: 'm1', content: 'Bonjour', direction: 'incoming' }]} {...threadProps} />);
    expect(screen.getByText('Bonjour').closest('[data-messaging-message-id="m1"]')).not.toBeNull();
    expect(ref.current).toBeInstanceOf(HTMLDivElement);
  });

  it('MAIR-1253 opens a day separator before the first message of each day, then « Nouveaux messages » before the first unread one', () => {
    const day = (id: string, dayLabel: string) => ({ id, content: `Message ${id}`, direction: 'incoming' as const, dayLabel });
    const { container } = render(<MessageThread
      hasConversation conversationKey="c1" unreadIds={['m3', 'm4']} {...threadProps}
      messages={[day('m1', '28 oct.'), day('m2', '28 oct.'), day('m3', 'Aujourd’hui'), day('m4', 'Aujourd’hui')]}
    />);
    const sequence = [...container.querySelectorAll('[data-day-separator], [data-new-messages-separator], [data-messaging-message-id]')]
      .map(node => node.getAttribute('data-messaging-message-id') ?? (node.hasAttribute('data-day-separator') ? `day:${node.textContent}` : 'new'));
    expect(sequence).toEqual(['day:28 oct.', 'm1', 'm2', 'day:Aujourd’hui', 'new', 'm3', 'm4']);
    expect(screen.getByRole('separator', { name: 'Nouveaux messages' })).toBeInTheDocument();
  });
});

describe('MessageThread empty states', () => {
  it('MAIR-870 renders a text placeholder as a muted lib Text and a DataState as is, centred', () => {
    const base = { messages: [], mentionOptions: [], businessReferenceOptions: [] };
    const { rerender } = render(<MessageThread {...base} hasConversation={false} emptyStateLabel="Sélectionnez une conversation pour commencer." />);
    const text = screen.getByText('Sélectionnez une conversation pour commencer.');
    expect(text.getAttribute('data-m360-component')).toContain('Text');
    expect(text.parentElement?.className).toContain('justify-center');
    rerender(<MessageThread {...base} hasConversation={false} emptyStateLabel={<DataState state="empty" title="Aucune conversation" />} />);
    expect(screen.getByText('Aucune conversation').closest('[data-m360-component~="DataState"]')).not.toBeNull();
  });

  it('MAIR-1171 picks one illustrated state: « Commencez à échanger » without conversation, « Sélectionnez une conversation » without selection, a small « Aucun message pour l’instant » in an empty thread', () => {
    const base = { messages: [], mentionOptions: [], businessReferenceOptions: [] };
    const state = (title: string) => screen.getByText(title).closest('[data-m360-component~="DataState"]');
    const { rerender, container } = render(<MessageThread {...base} hasConversation={false} conversationCount={0} />);
    expect(state('Commencez à échanger')).toHaveAttribute('data-size', 'm');
    expect(container.querySelectorAll('[data-m360-component~="DataState"]')).toHaveLength(1);
    rerender(<MessageThread {...base} hasConversation={false} conversationCount={3} />);
    expect(state('Sélectionnez une conversation')).toHaveAttribute('data-size', 'm');
    expect(screen.queryByText('Commencez à échanger')).toBeNull();
    rerender(<MessageThread {...base} hasConversation conversationCount={3} />);
    const empty = state('Aucun message pour l’instant');
    expect(empty).toHaveAttribute('data-size', 's');
    expect(empty?.parentElement?.className).toContain('justify-center');
  });
});

describe('MessageThread without any conversation (MAIR-1381)', () => {
  it('MAIR-1381 titles « Commencez à échanger » as the h2 of the area and offers its two actions, on the page background', () => {
    const base = { messages: [], mentionOptions: [], businessReferenceOptions: [] };
    const onNewMessage = vi.fn(); const onCreateGroup = vi.fn();
    const { container } = render(<MessageThread {...base} hasConversation={false} conversationCount={0} onNewMessage={onNewMessage} onCreateGroup={onCreateGroup} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Commencez à échanger' })).toBeVisible();
    expect(screen.getByText('Écrivez à un agent ou réunissez plusieurs agents dans un groupe.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau message' }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer un groupe' }));
    expect(onNewMessage).toHaveBeenCalledTimes(1); expect(onCreateGroup).toHaveBeenCalledTimes(1);
    expect(container.firstElementChild).toHaveClass('bg-[var(--mairie-background)]', 'gap-[14px]', 'px-[20px]', 'py-[18px]');
  });
});

// MAIR-1160: jsdom has no layout. The thread region gets a 300 px viewport over 100 px messages; the geometry
// follows its scrollTop so that the hook reads what an agent would see.
describe('MessageThread unread reading (MAIR-1160)', () => {
  const MESSAGE_HEIGHT = 100, VIEWPORT = 300;
  let restore: () => void = () => {};
  let scrolls: ScrollToOptions[] = [];
  let reduced = false;

  const install = (count: number) => {
    const proto = HTMLElement.prototype;
    const saved = {
      scrollHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!,
      clientHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!,
      scrollTo: (proto as { scrollTo?: unknown }).scrollTo,
      matchMedia: window.matchMedia,
    };
    const isRegion = (node: Element) => node.classList.contains('overflow-y-auto');
    const regionOf = (node: Element) => node.closest('.overflow-y-auto') as HTMLElement | null;
    Object.defineProperty(Element.prototype, 'scrollHeight', { configurable: true, get() { return isRegion(this) ? count * MESSAGE_HEIGHT : 0; } });
    Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { return isRegion(this) ? VIEWPORT : 0; } });
    proto.getBoundingClientRect = function rect(this: HTMLElement) {
      if (isRegion(this)) return { top: 0, bottom: VIEWPORT, left: 0, right: 500, width: 500, height: VIEWPORT, x: 0, y: 0, toJSON() {} } as DOMRect;
      const id = this.dataset.messagingMessageId;
      const region = regionOf(this);
      if (!id || !region) return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} } as DOMRect;
      const index = [...region.querySelectorAll('[data-messaging-message-id]')].indexOf(this);
      const top = index * MESSAGE_HEIGHT - region.scrollTop;
      return { top, bottom: top + MESSAGE_HEIGHT - 10, left: 0, right: 500, width: 500, height: MESSAGE_HEIGHT - 10, x: 0, y: top, toJSON() {} } as DOMRect;
    };
    (proto as unknown as { scrollTo: (options: ScrollToOptions) => void }).scrollTo = function scrollTo(this: HTMLElement, options: ScrollToOptions) {
      scrolls.push(options);
      this.scrollTop = Math.min(Number(options.top ?? 0), count * MESSAGE_HEIGHT - VIEWPORT);
    };
    window.matchMedia = ((query: string) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
    restore = () => {
      delete (proto as { getBoundingClientRect?: unknown }).getBoundingClientRect;
      Object.defineProperty(Element.prototype, 'scrollHeight', saved.scrollHeight);
      Object.defineProperty(Element.prototype, 'clientHeight', saved.clientHeight);
      (proto as { scrollTo?: unknown }).scrollTo = saved.scrollTo;
      window.matchMedia = saved.matchMedia;
    };
  };
  const messages = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `m${index + 1}`, content: `Message ${index + 1}`, direction: 'incoming' as const }));
  const region = () => document.querySelector<HTMLElement>('.overflow-y-auto')!;
  const agentScrollTo = (top: number) => {
    fireEvent.wheel(region());
    region().scrollTop = top;
    fireEvent.scroll(region());
  };

  afterEach(() => { restore(); scrolls = []; reduced = false; });

  it('opens on the first unread message after « Nouveaux messages » without marking it read', () => {
    install(10);
    const onRead = vi.fn();
    render(<MessageThread hasConversation conversationKey="c1" messages={messages(10)} unreadIds={['m5', 'm6', 'm7', 'm8', 'm9', 'm10']} onRead={onRead} {...threadProps} />);
    const separator = screen.getByRole('separator', { name: 'Nouveaux messages' });
    expect(separator.nextElementSibling).toHaveAttribute('data-messaging-message-id', 'm5');
    expect(scrolls[0]).toEqual({ top: 352, behavior: 'auto' });
    expect(onRead).not.toHaveBeenCalled();
    // m5 and m6 are on screen: four unread messages are left, announced in the polite region.
    expect(screen.getByRole('button', { name: '4 messages non lus, aller aux derniers messages' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '4 messages non lus, aller aux derniers messages' }).closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('counts down while the agent scrolls, then hides the pill and marks read once at the end', () => {
    install(10);
    const onRead = vi.fn();
    render(<MessageThread hasConversation conversationKey="c1" messages={messages(10)} unreadIds={['m5', 'm6', 'm7', 'm8', 'm9', 'm10']} onRead={onRead} {...threadProps} />);
    act(() => agentScrollTo(500));
    expect(screen.getByRole('button', { name: '2 messages non lus, aller aux derniers messages' })).toBeInTheDocument();
    expect(onRead).not.toHaveBeenCalled();
    act(() => agentScrollTo(700));
    expect(screen.queryByRole('button', { name: /messages? non lus?/ })).toBeNull();
    expect(onRead).toHaveBeenCalledTimes(1);
    act(() => agentScrollTo(700));
    expect(onRead).toHaveBeenCalledTimes(1);
  });

  it('a programmatic scroll to the end never marks read for the agent', () => {
    install(10);
    const onRead = vi.fn();
    render(<MessageThread hasConversation conversationKey="c1" messages={messages(10)} unreadIds={['m9', 'm10']} onRead={onRead} {...threadProps} />);
    act(() => { region().scrollTop = 700; fireEvent.scroll(region()); });
    expect(onRead).not.toHaveBeenCalled();
  });

  it('the pill scrolls smoothly to the last message and the end then marks read; instant under reduced motion', async () => {
    install(10);
    const onRead = vi.fn();
    const { unmount } = render(<MessageThread hasConversation conversationKey="c1" messages={messages(10)} unreadIds={['m5', 'm6', 'm7', 'm8', 'm9', 'm10']} onRead={onRead} {...threadProps} />);
    await userEvent.click(screen.getByRole('button', { name: '4 messages non lus, aller aux derniers messages' }));
    expect(scrolls.at(-1)).toEqual({ top: 1000, behavior: 'smooth' });
    act(() => { fireEvent.scroll(region()); });
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /messages non lus/ })).toBeNull();
    unmount();
    reduced = true;
    render(<MessageThread hasConversation conversationKey="c2" messages={messages(10)} unreadIds={['m8', 'm9', 'm10']} onRead={vi.fn()} {...threadProps} />);
    await userEvent.click(screen.getByRole('button', { name: /messages? non lus?/ }));
    expect(scrolls.at(-1)).toEqual({ top: 1000, behavior: 'auto' });
  });

  it('a thread without layout (hidden behind the list on a narrow screen) is not read at opening', () => {
    const onRead = vi.fn();
    render(<MessageThread hasConversation conversationKey="c1" messages={messages(2)} unreadIds={['m2']} onRead={onRead} {...threadProps} />);
    expect(onRead).not.toHaveBeenCalled();
  });

  it('a thread that does not scroll is marked read as soon as it is opened; without unread it opens at the end', () => {
    install(2);
    const onRead = vi.fn();
    const { rerender } = render(<MessageThread hasConversation conversationKey="c1" messages={messages(2)} unreadIds={['m2']} onRead={onRead} {...threadProps} />);
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /message non lu/ })).toBeNull();
    restore(); install(10); scrolls = [];
    rerender(<MessageThread hasConversation conversationKey="c3" messages={messages(10)} unreadIds={[]} onRead={onRead} {...threadProps} />);
    expect(scrolls[0]).toEqual({ top: 1000, behavior: 'auto' });
    expect(screen.queryByRole('separator')).toBeNull();
    expect(onRead).toHaveBeenCalledTimes(1);
  });
});

describe('MAIR-1225 quotes', () => {
  it('quotes the loaded message a reply answers when the BFF sent no quote, and « Message supprimé » once it is deleted', () => {
    const original = { id: 'm1', content: 'Bonjour à tous', text: 'Bonjour à tous', authorName: 'Sophie', direction: 'incoming' as const };
    const reply = { id: 'm2', content: 'Merci', direction: 'outgoing' as const, citation: 'm1' };
    const { rerender } = render(<MessageThread hasConversation messages={[original, reply]} {...threadProps} />);
    const quote = document.querySelector('[data-messaging-message-id="m2"] [data-message-quote]');
    expect(quote).toHaveTextContent('Sophie');
    expect(quote).toHaveTextContent('Bonjour à tous');
    expect(quote).not.toHaveTextContent('Message supprimé');
    rerender(<MessageThread hasConversation messages={[{ ...original, deleted: true }, reply]} {...threadProps} />);
    expect(document.querySelector('[data-messaging-message-id="m2"] [data-message-quote]')).toHaveTextContent('Message supprimé');
  });
});


describe('MAIR-1481 MessageThread follows new messages', () => {
  const say = (id: string, direction: 'incoming' | 'outgoing' = 'incoming') => ({ id, content: `Message ${id}`, direction });
  const base = { hasConversation: true, conversationKey: 'c1', mentionOptions: [], businessReferenceOptions: [] };
  const saved = ['scrollHeight', 'clientHeight'].map((name) => [name, Object.getOwnPropertyDescriptor(Element.prototype, name)!] as const);

  // jsdom has no layout: a 300 px region over 100 px messages.
  const layout = () => {
    HTMLElement.prototype.getBoundingClientRect = function rect(this: HTMLElement) {
      const region = this.closest('.overflow-y-auto') as HTMLElement;
      if (region === this) return { top: 0, bottom: 300 } as DOMRect;
      const top = [...region.querySelectorAll('[data-messaging-message-id]')].indexOf(this) * 100 - region.scrollTop;
      return { top, bottom: top + 90 } as DOMRect;
    };
    Object.defineProperty(Element.prototype, 'scrollHeight', { configurable: true, get() { return this.querySelectorAll('[data-messaging-message-id]').length * 100; } });
    Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { return 300; } });
  };
  afterEach(() => {
    delete (HTMLElement.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
    saved.forEach(([name, descriptor]) => Object.defineProperty(Element.prototype, name, descriptor));
  });

  const open = () => {
    layout();
    const ref = React.createRef<HTMLDivElement>();
    const messages = ['1', '2', '3', '4', '5'].map((id) => say(id));
    const view = render(<MessageThread ref={ref} {...base} messages={messages} />);
    const region = ref.current!;
    region.scrollTo = ((options: ScrollToOptions) => { region.scrollTop = Math.min(options.top!, region.scrollHeight - 300); }) as typeof region.scrollTo;
    const scrollTo = (top: number) => { region.scrollTop = top; fireEvent.scroll(region); };
    return { ...view, ref, messages, region, scrollTo };
  };

  it('stays at the end when it was there, without any pill', () => {
    const { rerender, ref, messages, region, scrollTo } = open();
    scrollTo(200);
    rerender(<MessageThread ref={ref} {...base} messages={[...messages, say('6')]} />);
    expect(region.scrollTop).toBe(300);
    expect(screen.queryByRole('button', { name: /aller aux derniers messages/ })).toBeNull();
  });

  it('keeps the position and counts the new message in the pill when the agent reads higher', () => {
    const { rerender, ref, messages, region, scrollTo } = open();
    scrollTo(0);
    rerender(<MessageThread ref={ref} {...base} messages={[...messages, say('6')]} />);
    expect(region.scrollTop).toBe(0);
    expect(screen.getByRole('button', { name: '1 message non lu, aller aux derniers messages' })).toBeInTheDocument();
  });

  it('goes to the end for my own send, even from higher up', () => {
    const { rerender, ref, messages, region, scrollTo } = open();
    scrollTo(0);
    region.scrollTo = vi.fn() as typeof region.scrollTo;
    rerender(<MessageThread ref={ref} {...base} messages={messages} pendingMessages={[{ ...say('send-1', 'outgoing'), id: 'send-1' }]} />);
    expect(region.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: region.scrollHeight }));
  });

  it('repeats neither avatar nor visible author in a block, and « Nouveaux messages » opens a new block', () => {
    const from = (id: string, grouped: boolean) => ({ ...say(id), authorName: 'Claire Martin', sentAt: '14:05', grouped });
    const { container } = render(<MessageThread {...base} unreadIds={['3']} messages={[from('1', false), from('2', true), from('3', true)]} />);
    expect(container.querySelectorAll('[data-message-avatar]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-bubble-time].sr-only')).toHaveLength(1);
  });
});
