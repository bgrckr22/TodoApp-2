import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MemberAvatarStackComponent } from './components/member-avatar-stack/member-avatar-stack.component';
import { MemberManagementModalComponent } from './components/member-management-modal/member-management-modal.component';

@NgModule({
  declarations: [
    MemberAvatarStackComponent,
    MemberManagementModalComponent,
  ],
  imports: [CommonModule, FormsModule],
  exports: [MemberAvatarStackComponent, MemberManagementModalComponent],
})
export class MemberModule {}
