import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';
import { RegisterComponent } from './component/register.component';

const routes: Routes = [{ path: '', component: RegisterComponent }];

@NgModule({
    declarations: [RegisterComponent],
    imports: [
        CommonModule,
        RouterModule.forChild(routes),
        FormsModule,
        ToastModule,
    ],
    providers: [MessageService],
})
export class RegisterModule { }
