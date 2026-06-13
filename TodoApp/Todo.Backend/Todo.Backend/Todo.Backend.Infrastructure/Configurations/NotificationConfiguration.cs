using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Infrastructure.Configurations;

internal sealed class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.ToTable("Notifications");

        builder.HasOne(n => n.Recipient)
               .WithMany()
               .HasForeignKey(n => n.RecipientUserId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(n => n.Actor)
               .WithMany()
               .HasForeignKey(n => n.ActorUserId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.Property(n => n.Type).HasConversion<int>();

        builder.HasIndex(n => new { n.RecipientUserId, n.IsRead, n.CreatedDate });
    }
}
