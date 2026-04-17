import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BoardComponent } from './components/board/board.component';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { TableModule } from 'primeng/table';
import { ToastModule } from 'primeng/toast';


const routes = [
  {
    path: '',
    component: BoardComponent,
  },

];

@NgModule({
  declarations: [
    BoardComponent
  ],
  imports :[
     CommonModule,
        RouterModule.forChild(routes),
        FormsModule,
        InputTextModule,
        ButtonModule,
        ToastModule,
        TableModule
        
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]

})

export class BoardModule { }
