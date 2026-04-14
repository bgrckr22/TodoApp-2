using GenericRepository;
using Todo.Backend.Domain.Entities;
using Todo.Backend.Domain.Repositories;
using Todo.Backend.Infrastructure.Context;

namespace Todo.Backend.Infrastructure.Repository
{
    internal sealed class EdgeRepository
     : Repository<Edge, ApplicationDbContext>, IEdgeRepository
    {
        public EdgeRepository(ApplicationDbContext context) : base(context)
        {
        }
    }
}
