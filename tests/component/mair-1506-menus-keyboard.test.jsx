import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConversationActionsMenu } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/components/MessagingChatHeader/components/ConversationActionsMenu';
import { NewConversationMenu } from '@/modules/messages/components/MessagesPage/components/MessagesWorkspace/components/Messaging/components/MessagingSidebar/components/SidebarHeader/components/NewConversationMenu';
import { ProjectActionsMenu } from '@/modules/projects/components/ProjectsWorkspace/components/ProjectCard/components/ProjectActionsMenu';
import { ProjectMoreMenu } from '@/modules/projects/components/ProjectsWorkspace/components/ProjectPage/components/ProjectPageHeader/components/ProjectMoreMenu';
import { ProjectReopenMenu } from '@/modules/projects/components/ProjectsWorkspace/components/ProjectPage/components/ProjectPageHeader/components/ProjectReopenMenu';
import { ProjectStatusMenu } from '@/modules/projects/components/ProjectsWorkspace/components/ProjectPage/components/ProjectPageHeader/components/ProjectStatusMenu';
import { TaskActionsMenu } from '@/modules/projects/components/ProjectsWorkspace/components/ProjectPage/components/ProjectTasksTab/components/TaskActionsMenu';

// MAIR-1506: lib-components 3.1.2 gives every DropdownMenu its keyboard. The menus of the sections wrote theirs by hand: each
// must still move by one entry, run its action once, close, and give the focus back to its trigger.
const project = { id: 'p1', title: 'Parc', status: 'todo', permissions: { canView: true, canEdit: true, canDelete: true, canDuplicate: true, canChangeStatus: true } };
const columns = [{ status: 'todo', label: 'À faire' }, { status: 'in-progress', label: 'En cours' }];
const conversation = { id: 'c1', name: 'Alice Martin', kind: 'direct' };

const menus = {
  'project card': (run) => [<ProjectActionsMenu key="m" project={project} onOpen={vi.fn()} onEdit={run} onDelete={vi.fn()} />, ['Ouvrir le projet', 'Modifier']],
  'project page, more': (run) => [<ProjectMoreMenu key="m" title="Parc" onEdit={vi.fn()} onDuplicate={run} />, ['Modifier', 'Dupliquer']],
  'project page, reopen': (run) => [<ProjectReopenMenu key="m" onReopen={run} />, ['À faire', 'En cours']],
  'project page, status': (run) => [<ProjectStatusMenu key="m" status="todo" onChange={run} />, ['À faire', 'En cours']],
  'task': (run) => [<TaskActionsMenu key="m" title="Relevé" column="todo" columns={columns} trigger="status" onMove={run} />, ['À faire', 'En cours']],
  'new conversation': (run) => [<NewConversationMenu key="m" label="Nouvelle conversation" newMessageLabel="Nouveau message" createGroupLabel="Créer un groupe" onNewMessageClick={vi.fn()} onCreateGroupClick={run} />, ['Nouveau message', 'Créer un groupe']],
  'conversation': (run) => [<ConversationActionsMenu key="m" conversation={conversation} label="Plus d’actions" deleteLabel="Supprimer la conversation" readPending={false} onReadVisibleMessages={vi.fn()} onSearch={run} />, ['Marquer les messages comme lus', 'Rechercher dans la conversation']],
};

describe('MAIR-1506 the menus of the sections with the keyboard of the lib', () => {
  for (const [name, build] of Object.entries(menus)) for (const key of ['{Enter}', ' ']) {
    it(`${name}: ${key === ' ' ? 'Espace' : 'Entrée'} runs the second entry once and gives the focus back`, async () => {
      const run = vi.fn();
      const [menu, [first, second]] = build(run);
      const user = userEvent.setup();
      render(menu);
      const trigger = screen.getByRole('button');
      trigger.focus();
      await user.keyboard('{ArrowDown}');
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(screen.getAllByRole('menu')).toHaveLength(1);
      expect(document.activeElement.textContent).toBe(first);
      await user.keyboard('{ArrowDown}');
      expect(document.activeElement.textContent).toBe(second);
      expect(document.activeElement.getAttribute('role')).toMatch(/^menuitem/);
      await user.keyboard(key);
      expect(run).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
    });
  }

  it('Échap closes a menu without running anything', async () => {
    for (const build of Object.values(menus)) {
      const run = vi.fn();
      const { unmount } = render(build(run)[0]);
      const trigger = screen.getByRole('button');
      trigger.focus();
      await userEvent.keyboard('{ArrowDown}{ArrowDown}{Escape}');
      expect(screen.queryByRole('menu')).toBeNull();
      expect(document.activeElement).toBe(trigger);
      expect(run).not.toHaveBeenCalled();
      unmount();
    }
  });
});
