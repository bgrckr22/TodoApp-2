using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class NotificationRepository
    : Repository<Notification, ApplicationDbContext>, INotificationRepository
{
    public NotificationRepository(ApplicationDbContext context) : base(context) { }
}
