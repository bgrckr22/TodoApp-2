import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { ConfirmEmailComponent } from './confirm-email.component';

const routes: Routes = [{ path: '', component: ConfirmEmailComponent }];

@NgModule({
  declarations: [ConfirmEmailComponent],
  imports: [CommonModule, RouterModule.forChild(routes)],
})
export class ConfirmEmailModule {}
