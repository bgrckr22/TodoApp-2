import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { RippleModule } from 'primeng/ripple';
import { ToastModule } from 'primeng/toast';
import { AppMenuComponent } from './sidebar/app.menu.component';
import { AppMenuitemComponent } from './sidebar/app.menuitem.component';
import { AppFooterComponent } from './app.footer.component';
import { AppSidebarComponent } from './sidebar/app.sidebar.component';
import { AppLayoutComponent } from './app.layout.component';
import { AppTopBarComponent } from './app.topbar.component';
import { EditorModule } from '../editor/editor.module';
import { MemberModule } from '../member/member.module';
import { AppNodesidebarComponent } from './sidebar/app.nodesidebar.component';
import { HyperspaceComponent } from '../shared/hyperspace.component';
import { GlitchTransitionComponent } from '../shared/glitch-transition.component';
import { CoachMarkComponent } from '../shared/coach/coach-mark.component';
import { CoachTargetDirective } from '../shared/coach/coach-target.directive';

@NgModule({
    declarations: [
        AppMenuitemComponent,
        AppTopBarComponent,
        AppFooterComponent,
        AppMenuComponent,
        AppSidebarComponent,
        AppLayoutComponent,
        AppNodesidebarComponent,
        HyperspaceComponent,
        GlitchTransitionComponent,
        CoachMarkComponent,
    ],
    imports: [
        CommonModule,
        FormsModule,
        RouterModule,
        RippleModule,
        ToastModule,
        EditorModule,
        MemberModule,
        CoachTargetDirective,
    ],
    exports: [AppLayoutComponent],
    schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AppLayoutModule { }
