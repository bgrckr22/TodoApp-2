using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Infrastructure.Configurations;

internal sealed class NodeFileConfiguration : IEntityTypeConfiguration<NodeFile>
{
    private const long MaxFileSizeBytes = 20 * 1024 * 1024; // 20 MB hard limit

    public void Configure(EntityTypeBuilder<NodeFile> builder)
    {
        builder.ToTable("NodeFiles");

        builder.HasOne(f => f.Node)
               .WithMany(n => n.Files)
               .HasForeignKey(f => f.NodeId)
               .OnDelete(DeleteBehavior.Cascade);

        builder.Property(f => f.FileName)
               .IsRequired()
               .HasMaxLength(500);

        builder.Property(f => f.MimeType)
               .HasMaxLength(200);

        // FileData stored as VARBINARY(MAX) — EF default for byte[]
        builder.Property(f => f.FileData)
               .IsRequired();

        builder.HasIndex(f => f.NodeId);
    }
}
