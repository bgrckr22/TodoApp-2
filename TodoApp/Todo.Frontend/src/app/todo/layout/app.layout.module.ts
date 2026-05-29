import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { RippleModule } from 'primeng/ripple';
import { AppMenuComponent } from './sidebar/app.menu.component';
import { AppMenuitemComponent } from './sidebar/app.menuitem.component';
import { RouterModule } from '@angular/router';
import { AppFooterComponent } from './app.footer.component';
import { AppSidebarComponent } from './sidebar/app.sidebar.component';
import { AppLayoutComponent } from './app.layout.component';
import { ToastModule } from 'primeng/toast';
import { HttpClientModule } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { AppTopBarComponent } from './app.topbar.component';
import { EditorModule } from '../editor/editor.module';
import { MemberModule } from '../member/member.module';
import { AppNodesidebarComponent } from './sidebar/app.nodesidebar.component';

@NgModule({
    declarations: [
        AppMenuitemComponent,
        AppTopBarComponent,
        AppFooterComponent,
        AppMenuComponent,
        AppSidebarComponent,
        AppLayoutComponent,
        AppNodesidebarComponent,
    ],
    imports: [
        CommonModule,
        BrowserModule,
        FormsModule,
        HttpClientModule,
        BrowserAnimationsModule,
        RippleModule,
        RouterModule,
        ToastModule,
        EditorModule,
        MemberModule,
    ],
    exports: [AppLayoutComponent],
    schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AppLayoutModule { }
