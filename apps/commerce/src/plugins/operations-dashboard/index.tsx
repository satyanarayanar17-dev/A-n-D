import { defineDashboardExtension } from '@vendure/dashboard';
import { ActivityIcon } from 'lucide-react';
import { OperationsPage } from './operations-page';

defineDashboardExtension({
  navSections: [{ id: 'angels-demons-operations', title: 'Operations', icon: ActivityIcon, order: 1 }],
  routes: [{
    path: '/operations',
    component: () => <OperationsPage />,
    navMenuItem: {
      sectionId: 'angels-demons-operations',
      title: 'Store overview',
      icon: ActivityIcon,
      isVisible: context => context.isSuperAdmin || context.hasPermissions(['ReadOrder']),
    },
  }],
});
