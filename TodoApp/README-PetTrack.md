# PetTrack

PetTrack, evcil hayvan sahipleri için aktivite, sağlık ve veteriner randevusu yönetim uygulamasıdır.

## Sağlanan iş kuralları

- Her kullanıcı yalnızca kendi hayvanlarının verilerine erişebilir.
- Bir takip cihazından gelen aktivite kaydı düşük adım sayısı için uyarı, 39.0°C üzerindeki değer için kritik alarm üretir.
- Aynı hayvan için aynı anda ikinci veteriner randevusu kaydedilemez.
- Aşı kayıtları tutulur ve hayvanlar aşı kaydı sayısına göre sağlık raporunda sıralanır.

## Çalıştırma

1. SQL Server LocalDB'yi başlatın: `sqllocaldb start MSSQLLocalDB`.
2. `Todo.Backend/Todo.Backend` klasöründe `dotnet run --project Todo.Backend.WebAPI` komutunu çalıştırın. Uygulama ilk çalıştırmada `PetTrackDb` veritabanını otomatik oluşturur.
3. `Todo.Frontend` klasöründe `npm install` ve `npm start` komutlarını çalıştırın.
4. `/register` üzerinden hesap oluşturun; sonra giriş yapın.

## PetTrack API

- `POST /api/PetTrack/CreatePet`
- `POST /api/PetTrack/RegisterDevice`
- `POST /api/PetTrack/AddActivity`
- `POST /api/PetTrack/AddAppointment`
- `POST /api/PetTrack/AddVaccination`
- `GET /api/PetTrack/GetDashboard`
- `GET /api/PetTrack/GetHealthiestPets`
- `GET /api/PetTrack/GetAlerts`
- `POST /api/PetTrack/SeedDemoData` — boş bir hesap için Fındık, Mırnav ve Paşa örnek verilerini ekler.

Tüm PetTrack uçları JWT ile korunur. Swagger geliştirme ortamında kullanılabilir.
