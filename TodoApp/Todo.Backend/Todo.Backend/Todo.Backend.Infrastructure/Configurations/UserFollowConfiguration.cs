using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Infrastructure.Configurations;

internal sealed class UserFollowConfiguration : IEntityTypeConfiguration<UserFollow>
{
    public void Configure(EntityTypeBuilder<UserFollow> builder)
    {
        builder.ToTable("UserFollows");

        builder.HasOne(f => f.Follower)
               .WithMany()
               .HasForeignKey(f => f.FollowerId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(f => f.Following)
               .WithMany()
               .HasForeignKey(f => f.FollowingId)
               .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(f => new { f.FollowerId, f.FollowingId }).IsUnique();
    }
}
