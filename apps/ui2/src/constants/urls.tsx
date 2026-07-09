import { ComponentType, lazy } from 'react';
import { NoAuthLayout } from '../layouts/NoAuthLayout';
import { APP_NAME } from './globals';
import { AppLayout } from '@/layouts/AppLayout';
import { PublicLayout } from '@/layouts/PublicLayout';

// Lazy load page components
const LogInPage = lazy(() => import('../pages/LogInPage').then(module => ({ default: module.LogInPage })));
const SignUpPage = lazy(() => import('../pages/SignUpPage').then(module => ({ default: module.SignUpPage })));
const DashboardPage = lazy(() => import('@/pages/DashboardPage/DashboardPage').then(module => ({ default: module.DashboardPage })));
const TasksPage = lazy(() => import('@/pages/TasksPage/TasksPage'));
const NotebooksPage = lazy(() => import('@/pages/NotebooksPage/NotebooksPage').then(module => ({ default: module.NotebooksPage })));
const NotebookPage = lazy(() => import('@/pages/NotebookPage/NotebookPage'));
const CreateNotePage = lazy(() => import('@/pages/CreateNotePage').then(module => ({ default: module.CreateNotePage })));
const NotePage = lazy(() => import('@/pages/NotePage/NotePage'));
const TaskPage = lazy(() => import('@/pages/TaskPage/TaskPage'));
const TagsPage = lazy(() => import('@/pages/TagsPage/TagsPage'));
const QuestionsPage = lazy(() => import('@/pages/QuestionsPage'));
const SettingsPage = lazy(() => import('@/pages/SettingsPage').then(module => ({ default: module.SettingsPage })))
const ChatPage = lazy(() => import('@/pages/ChatPage/ChatPage'));
const SharedNotePage = lazy(() => import('@/pages/SharedNotePage/SharedNotePage'));

function pageTitle(pageName?: string) {
  if (!pageName) return APP_NAME;
  return `${pageName} | ${APP_NAME}`;
}

export type UrlName = 'login' | 'signup' | 'dashboard' | 'tasks' | 'task' | 'notebooks' | 'notebook' | 'createNote' | 'note' | 'tags' | 'questions' | 'settings' | 'chat' | 'chatConversation' | 'sharedNote';

export interface Url {
  name: UrlName;
  path: (..._args: string[]) => string;
  urlTemplate: string;
  pageComponent: ComponentType;
  title?: string;
  layoutComponent: ComponentType;
}

export const urls: Url[] = [
  {
    name: 'login',
    path: () => '/login',
    urlTemplate: '/login',
    pageComponent: LogInPage,
    title: pageTitle('Log In'),
    layoutComponent: NoAuthLayout
  },
  {
    name: 'signup',
    path: () => '/signup',
    urlTemplate: '/signup',
    pageComponent: SignUpPage,
    title: pageTitle('Sign Up'),
    layoutComponent: NoAuthLayout
  },
  {
    name: 'dashboard',
    path: () => '/',
    urlTemplate: '/',
    pageComponent: DashboardPage,
    title: pageTitle('Dashboard'),
    layoutComponent: AppLayout
  },
  {
    name: 'tasks',
    path: () => '/tasks',
    urlTemplate: '/tasks',
    pageComponent: TasksPage,
    title: pageTitle('Tasks'),
    layoutComponent: AppLayout
  },
  {
    name: 'task',
    path: (taskId?: string) => taskId ? `/tasks/${taskId}` : '/tasks/:taskId',
    urlTemplate: '/tasks/:taskId',
    pageComponent: TaskPage,
    title: pageTitle('Task'),
    layoutComponent: AppLayout
  },
  {
    name: 'notebooks',
    path: () => '/notebooks',
    urlTemplate: '/notebooks',
    pageComponent: NotebooksPage,
    title: pageTitle('Notebooks'),
    layoutComponent: AppLayout
  },
  {
    name: 'notebook',
    path: (notebookId?: string) => notebookId ? `/notebooks/${notebookId}` : '/notebooks/:notebookId',
    urlTemplate: '/notebooks/:notebookId',
    pageComponent: NotebookPage,
    title: pageTitle('Notebook'),
    layoutComponent: AppLayout
  },
  {
    name: 'createNote',
    path: () => '/notes/new',
    urlTemplate: '/notes/new',
    pageComponent: CreateNotePage,
    title: pageTitle('Create Note'),
    layoutComponent: AppLayout
  },
  {
    name: 'note',
    path: (noteId?: string) => noteId ? `/notes/${noteId}` : '/notes/:noteId',
    urlTemplate: '/notes/:noteId',
    pageComponent: NotePage,
    title: pageTitle('Note'),
    layoutComponent: AppLayout
  },
  {
    name: 'tags',
    path: () => '/tags',
    urlTemplate: '/tags',
    pageComponent: TagsPage,
    title: pageTitle('Tags'),
    layoutComponent: AppLayout
  },
  {
    name: 'questions',
    path: () => '/questions',
    urlTemplate: '/questions',
    pageComponent: QuestionsPage,
    title: pageTitle('Questions'),
    layoutComponent: AppLayout
  },
  {
    name: 'settings',
    path: () => '/settings',
    urlTemplate: '/settings',
    pageComponent: SettingsPage,
    title: pageTitle('Settings'),
    layoutComponent: AppLayout
  },
  {
    name: 'chat',
    path: () => '/chat',
    urlTemplate: '/chat',
    pageComponent: ChatPage,
    title: pageTitle('AI Chat'),
    layoutComponent: AppLayout
  },
  {
    name: 'chatConversation',
    path: (conversationId?: string) => conversationId ? `/chat/${conversationId}` : '/chat/:conversationId',
    urlTemplate: '/chat/:conversationId',
    pageComponent: ChatPage,
    title: pageTitle('AI Chat'),
    layoutComponent: AppLayout
  },
  {
    name: 'sharedNote',
    path: (token?: string) => token ? `/share/${token}` : '/share/:token',
    urlTemplate: '/share/:token',
    pageComponent: SharedNotePage,
    title: pageTitle('Shared Note'),
    layoutComponent: PublicLayout
  }
];

export function getUrl(name: UrlName): Url {
  const url = urls.find(url => url.name === name);
  if (!url) {
    throw new Error(`Url ${name} not found`);
  }

  return url;
}
