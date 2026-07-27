import { OnInit } from '@angular/core';
import { Component } from '@angular/core';
import { LayoutService } from './service/app.layout.service';
import { DecodeService } from '../service/decode.service';

@Component({
    selector: 'app-menu',
    templateUrl: './app.menu.component.html'
})
export class AppMenuComponent implements OnInit {

    model: any[] = [];
    typeId: number = 0;

    constructor(public layoutService: LayoutService, private decodeService: DecodeService) { }

    ngOnInit() {
        this.model = [{
            label: 'Welcome ' + this.decodeService.getName(),
            items: [
                { label: 'PetTrack Paneli', icon: 'pi pi-fw pi-home', routerLink: ['/home'] },
                { label: 'Evcil Hayvanlar', icon: 'pi pi-fw pi-heart', routerLink: ['/home'] },
                { label: 'Sağlık ve Uyarılar', icon: 'pi pi-fw pi-bell', routerLink: ['/home'] },
            ]
        }];
    }
}
