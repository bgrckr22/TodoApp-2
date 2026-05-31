using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository;

internal sealed class NodeFileRepository
    : Repository<NodeFile, ApplicationDbContext>, INodeFileRepository
{
    public NodeFileRepository(ApplicationDbContext context) : base(context) { }
}
