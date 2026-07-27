import { RouterModule, PreloadAllModules } from '@angular/router';
import { NgModule } from '@angular/core';
import { AuthGuard } from './todo/login/guard/auth.guard';
import { RoleGuard } from './todo/login/guard/role.guard';
import { AppLayoutComponent } from './todo/layout/app.layout.component';

@NgModule({
    imports: [
        RouterModule.forRoot([
            {
                path: '',
                component: AppLayoutComponent,
                canActivate: [AuthGuard],
                children: [
                    {
                        path: '',
                        loadChildren: () => import('./todo/dashboard/dashboard.module').then(m => m.DashboardModule),
                        canActivate: [AuthGuard],
                    },
                    {
                        path: 'pettrack',
                        loadChildren: () => import('./pettrack/pettrack.module').then(m => m.PetTrackModule),
                        canActivate: [AuthGuard],
                    },
                    {
                        path: 'board',
                        canActivate: [AuthGuard],
                        children: [
                            {
                                path: '',
                                loadChildren: () => import('./todo/board/board.module').then(m => m.BoardModule),
                            },
                        ],
                    },
                    {
                        path: 'feed',
                        canActivate: [AuthGuard],
                        children: [
                            {
                                path: '',
                                loadChildren: () => import('./todo/feed/feed.module').then(m => m.FeedModule),
                            },
                        ],
                    },
                    {
                        path: 'storyboard',
                        canActivate: [AuthGuard],
                        loadChildren: () => import('./todo/storyboard/storyboard.module').then(m => m.StoryboardModule),
                    },
                    {
                        path: 'u',
                        canActivate: [AuthGuard],
                        loadChildren: () => import('./todo/profile/profile.module').then(m => m.ProfileModule),
                    },
                    {
                        path: 'todo',
                        canActivate: [AuthGuard],
                        children: [
                            {
                                path: '',
                                loadChildren: () => import('./todo/main/main.module').then(m => m.MainModule),
                            },
                            {
                                path: 'form',
                                loadChildren: () => import('./todo/main/main.module').then(m => m.MainModule),
                            },
                            {
                                path: 'form/:id',
                                loadChildren: () => import('./todo/main/main.module').then(m => m.MainModule),
                            }
                        ],
                    },
                    {
                        path: 'admin',
                        canActivate: [AuthGuard, RoleGuard],
                        data: { roles: ['Admin'] },
                        loadChildren: () => import('./todo/admin/admin.module').then(m => m.AdminModule),
                    },
                ],
            },
            {
                path: 'login',
                loadChildren: () => import('./todo/login/login.module').then(m => m.LoginModule),
            },
            {
                path: 'register',
                loadChildren: () => import('./todo/register/register.module').then(m => m.RegisterModule),
            },
            {
                path: 'forgot-password',
                loadChildren: () => import('./todo/forgot-password/forgot-password.module').then(m => m.ForgotPasswordModule),
            },
            {
                path: 'reset-password',
                loadChildren: () => import('./todo/reset-password/reset-password.module').then(m => m.ResetPasswordModule),
            },
            {
                path: 'confirm-email',
                loadChildren: () => import('./todo/confirm-email/confirm-email.module').then(m => m.ConfirmEmailModule),
            },
            {
                path: '**',
                redirectTo: '',
            }
        ], {
            scrollPositionRestoration: 'enabled',
            anchorScrolling: 'enabled',
            preloadingStrategy: PreloadAllModules,
        })
    ],
    exports: [RouterModule]
})
export class AppRoutingModule { }
